-- migration-mode: expand

alter table public.sales_orders
  add column if not exists invoice_id uuid,
  add constraint sales_orders_invoice_organization_fk
    foreign key (invoice_id, organization_id)
    references public.invoices(id, organization_id) on delete restrict;

create unique index if not exists sales_orders_invoice_unique
  on public.sales_orders (organization_id, invoice_id)
  where invoice_id is not null;

create or replace function private.enforce_sales_order_approval_policy()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if old.status = 'pending_approval' and new.status = 'approved' then
    perform private.require_administrator_aal2();
    if new.created_by = auth.uid() and exists (
      select 1 from public.profiles profile
      where profile.organization_id = new.organization_id
        and profile.id <> auth.uid()
        and profile.role in ('owner', 'admin')
    ) then
      raise exception using errcode = 'CCFOR',
        message = 'El creador no puede aprobar su propio pedido.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_sales_order_approval_policy()
  from public, anon, authenticated;
create trigger sales_orders_require_controlled_approval
before update on public.sales_orders
for each row execute function private.enforce_sales_order_approval_policy();

alter table public.secure_documents
  add column if not exists request_key text,
  add column if not exists checksum_sha256 text,
  add column if not exists content_length bigint,
  add column if not exists completed_at timestamptz,
  add column if not exists failure_reason text,
  add column if not exists download_count integer not null default 0;

create unique index if not exists secure_documents_request_key_unique
  on public.secure_documents (organization_id, request_key);

alter table public.portfolio_import_jobs
  add column if not exists skipped_rows integer not null default 0,
  add column if not exists content_hash text;

create table if not exists private.portfolio_import_payloads (
  job_id uuid primary key references public.portfolio_import_jobs(id)
    on delete cascade,
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  currency text not null,
  payload jsonb not null,
  created_at timestamptz not null default clock_timestamp()
);
revoke all on private.portfolio_import_payloads from public, anon, authenticated;

insert into private.portfolio_import_payloads (
  job_id, organization_id, currency, payload
)
select id, organization_id, currency, payload
from public.portfolio_import_jobs
where jsonb_array_length(payload) > 0
on conflict (job_id) do nothing;
update public.portfolio_import_jobs set payload = '[]'::jsonb
where jsonb_array_length(payload) > 0;

create table if not exists public.portfolio_import_job_errors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  job_id uuid not null references public.portfolio_import_jobs(id)
    on delete cascade,
  row_number integer not null,
  code text not null,
  detail text not null,
  created_at timestamptz not null default clock_timestamp(),
  unique (job_id, row_number)
);
alter table public.portfolio_import_job_errors enable row level security;
create policy "members read portfolio import errors"
  on public.portfolio_import_job_errors for select to authenticated
  using (organization_id = public.current_organization_id());
revoke insert, update, delete on public.portfolio_import_job_errors
  from authenticated;
grant select on public.portfolio_import_job_errors to authenticated;

create table if not exists public.workspace_notification_states (
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  notification_key text not null,
  read_at timestamptz,
  dismissed_at timestamptz,
  snoozed_until timestamptz,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (organization_id, user_id, notification_key)
);
alter table public.workspace_notification_states enable row level security;
create policy "members read own notification states"
  on public.workspace_notification_states for select to authenticated
  using (
    organization_id = public.current_organization_id()
    and user_id = auth.uid()
  );
revoke insert, update, delete on public.workspace_notification_states
  from authenticated;
grant select on public.workspace_notification_states to authenticated;

create or replace function public.transition_sales_order(
  requested_order_id uuid,
  transition text,
  rationale text,
  requested_invoice_id uuid default null,
  idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
-- Event contract anchors:
-- 'sales-order.fulfilled', 1,
-- 'sales-order.cancelled', 1,
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  selected_order public.sales_orders%rowtype;
  selected_invoice public.invoices%rowtype;
  request_hash text;
  stored public.idempotency_keys%rowtype;
  target_status text;
  event_type text;
  response jsonb;
begin
  if current_org_id is null or current_actor_id is null
    or public.current_member_role() not in ('owner', 'admin') then
    raise exception using errcode = 'CCFOR',
      message = 'Solo administradores pueden cerrar pedidos.';
  end if;
  perform private.require_administrator_aal2();
  if transition not in ('fulfill', 'cancel')
    or length(trim(coalesce(rationale, ''))) < 10
    or length(trim(coalesce(idempotency_key, ''))) < 8 then
    raise exception using errcode = 'CCVAL',
      message = 'La transición y su sustento no son válidos.';
  end if;
  request_hash := encode(digest(concat_ws(
    '|', requested_order_id, transition, rationale, requested_invoice_id
  ), 'sha256'), 'hex');
  insert into public.idempotency_keys (
    organization_id, key, operation, request_hash, locked_at
  ) values (
    current_org_id, idempotency_key, 'transition_sales_order',
    request_hash, clock_timestamp()
  ) on conflict on constraint idempotency_keys_organization_key_unique
    do nothing;
  select * into stored from public.idempotency_keys keys
  where keys.organization_id = current_org_id
    and keys.key = idempotency_key
  for update;
  if stored.operation <> 'transition_sales_order'
    or stored.request_hash <> request_hash then
    raise exception using errcode = 'CCIDM',
      message = 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored.completed_at is not null then return stored.response_body; end if;

  select * into selected_order from public.sales_orders orders
  where orders.id = requested_order_id
    and orders.organization_id = current_org_id
  for update;
  if not found then
    raise exception using errcode = 'CCNFD', message = 'El pedido no existe.';
  end if;
  if transition = 'fulfill' then
    if selected_order.status <> 'approved' or requested_invoice_id is null then
      raise exception using errcode = 'CCVAL',
        message = 'Solo un pedido aprobado puede marcarse como facturado.';
    end if;
    select * into selected_invoice from public.invoices invoice
    where invoice.id = requested_invoice_id
      and invoice.organization_id = current_org_id
      and invoice.client_id = selected_order.client_id
      and invoice.currency = selected_order.currency
      and invoice.deleted_at is null;
    if not found or selected_invoice.original_amount < selected_order.amount then
      raise exception using errcode = 'CCVAL',
        message = 'La factura no corresponde al pedido aprobado.';
    end if;
    target_status := 'fulfilled';
    event_type := 'sales-order.fulfilled';
  else
    if selected_order.status not in ('pending_approval', 'approved') then
      raise exception using errcode = 'CCVAL',
        message = 'El pedido ya se encuentra cerrado.';
    end if;
    target_status := 'cancelled';
    event_type := 'sales-order.cancelled';
  end if;
  update public.sales_orders set
    status = target_status,
    invoice_id = case when target_status = 'fulfilled'
      then requested_invoice_id else invoice_id end,
    rationale = trim(transition_sales_order.rationale),
    reviewed_by = current_actor_id,
    reviewed_at = clock_timestamp(),
    updated_at = clock_timestamp()
  where id = selected_order.id
  returning * into selected_order;
  response := jsonb_build_object(
    'orderId', selected_order.id, 'status', selected_order.status,
    'invoiceId', selected_order.invoice_id
  );
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'sales_order', selected_order.id,
    transition, jsonb_build_object(
      'invoiceId', selected_order.invoice_id, 'rationale', trim(rationale)
    )
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id, 'sales_order', selected_order.id, event_type, 1,
    response || jsonb_build_object('clientId', selected_order.client_id)
  );
  insert into public.client_activity_events (
    organization_id, client_id, event_type, entity_type, entity_id,
    title, detail, actor_id
  ) values (
    current_org_id, selected_order.client_id, event_type, 'sales_order',
    selected_order.id,
    case when target_status = 'fulfilled'
      then 'Pedido facturado' else 'Pedido cancelado' end,
    trim(rationale), current_actor_id
  );
  update public.idempotency_keys set
    response_status = 200, response_body = response,
    completed_at = clock_timestamp(), locked_at = null
  where organization_id = current_org_id and key = idempotency_key;
  return response;
end;
$$;
revoke all on function public.transition_sales_order(
  uuid, text, text, uuid, text
) from public, anon;
grant execute on function public.transition_sales_order(
  uuid, text, text, uuid, text
) to authenticated;

create or replace function public.set_workspace_notification_state(
  notification_key text,
  notification_action text,
  snoozed_until timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
begin
  if current_org_id is null or current_actor_id is null then
    raise exception using errcode = 'CCFOR',
      message = 'La sesión no pertenece a una organización.';
  end if;
  if notification_action not in ('read', 'dismiss', 'snooze', 'restore')
    or length(trim(coalesce(notification_key, ''))) < 3
    or (
      notification_action = 'snooze'
      and (snoozed_until is null or snoozed_until <= clock_timestamp())
    ) then
    raise exception using errcode = 'CCVAL',
      message = 'La acción de notificación no es válida.';
  end if;
  insert into public.workspace_notification_states (
    organization_id, user_id, notification_key,
    read_at, dismissed_at, snoozed_until
  ) values (
    current_org_id, current_actor_id,
    set_workspace_notification_state.notification_key,
    case when notification_action in ('read', 'dismiss')
      then clock_timestamp() end,
    case when notification_action = 'dismiss' then clock_timestamp() end,
    case when notification_action = 'snooze'
      then set_workspace_notification_state.snoozed_until end
  )
  on conflict on constraint workspace_notification_states_pkey do update set
    read_at = case
      when notification_action = 'restore' then null
      when notification_action in ('read', 'dismiss')
        then clock_timestamp()
      else workspace_notification_states.read_at end,
    dismissed_at = case
      when notification_action = 'restore' then null
      when notification_action = 'dismiss' then clock_timestamp()
      else workspace_notification_states.dismissed_at end,
    snoozed_until = case
      when notification_action = 'restore' then null
      when notification_action = 'snooze'
        then set_workspace_notification_state.snoozed_until
      else workspace_notification_states.snoozed_until end,
    updated_at = clock_timestamp();
end;
$$;
revoke all on function public.set_workspace_notification_state(
  text, text, timestamptz
) from public, anon;
grant execute on function public.set_workspace_notification_state(
  text, text, timestamptz
) to authenticated;

create or replace function public.enqueue_portfolio_import(
  invoices jsonb,
  currency text,
  file_name text,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  job public.portfolio_import_jobs%rowtype;
  inserted boolean := true;
  payload_hash text;
begin
  if current_org_id is null or current_actor_id is null
    or public.current_member_role() not in ('owner', 'admin', 'collector') then
    raise exception using errcode = 'CCFOR',
      message = 'El rol no puede importar facturas.';
  end if;
  if jsonb_typeof(invoices) <> 'array'
    or jsonb_array_length(invoices) not between 250 and 10000
    or length(trim(coalesce(file_name, ''))) < 3
    or length(trim(coalesce(idempotency_key, ''))) < 8 then
    raise exception using errcode = 'CCVAL',
      message = 'La importación grande no es válida.';
  end if;
  if not exists (
    select 1 from public.organizations organization
    where organization.id = current_org_id
      and organization.currency = enqueue_portfolio_import.currency
  ) then
    raise exception using errcode = 'CCVAL',
      message = 'La moneda no corresponde a la organización.';
  end if;
  payload_hash := encode(digest(invoices::text, 'sha256'), 'hex');
  insert into public.portfolio_import_jobs (
    organization_id, file_name, total_rows, currency, payload,
    idempotency_key, content_hash, created_by
  ) values (
    current_org_id, trim(file_name), jsonb_array_length(invoices),
    currency, '[]'::jsonb, idempotency_key, payload_hash, current_actor_id
  )
  on conflict on constraint portfolio_import_jobs_idempotency_unique do nothing
  returning * into job;
  if job.id is null then
    inserted := false;
    select * into job from public.portfolio_import_jobs existing
    where existing.organization_id = current_org_id
      and existing.idempotency_key = enqueue_portfolio_import.idempotency_key;
  else
    insert into private.portfolio_import_payloads (
      job_id, organization_id, currency, payload
    ) values (job.id, current_org_id, currency, invoices);
    insert into public.audit_events (
      organization_id, actor_id, entity_type, entity_id, action, metadata
    ) values (
      current_org_id, current_actor_id, 'portfolio_import', job.id, 'queued',
      jsonb_build_object(
        'fileName', job.file_name, 'rows', job.total_rows,
        'contentHash', payload_hash
      )
    );
    insert into public.outbox_events (
      organization_id, aggregate_type, aggregate_id, event_type,
      event_version, payload
    ) values (
      current_org_id, 'portfolio_import', job.id,
      'portfolio-import.queued', 1,
      jsonb_build_object(
        'jobId', job.id, 'fileName', job.file_name, 'rows', job.total_rows
      )
    );
  end if;
  return jsonb_build_object(
    'jobId', job.id, 'status', job.status, 'duplicate', not inserted,
    'contentHash', job.content_hash
  );
end;
$$;

create or replace function public.claim_portfolio_import_jobs(
  worker_id text,
  batch_size integer default 5
)
-- Preserve the original return type during this expand migration. Payloads are
-- deliberately no longer exposed: workers receive an empty placeholder and
-- process the real data through the private chunk function below.
returns table (
  job_id uuid,
  organization_id uuid,
  payload jsonb,
  currency text
)
language sql
security definer
set search_path = public
as $$
  with candidates as (
    select job.id
    from public.portfolio_import_jobs job
    where job.status = 'queued'
      or (
        job.status = 'processing'
        and job.locked_until < clock_timestamp()
        and job.attempts < 5
      )
    order by job.created_at
    for update skip locked
    limit greatest(1, least(batch_size, 20))
  ),
  claimed as (
    update public.portfolio_import_jobs job
    set status = 'processing',
        worker_id = claim_portfolio_import_jobs.worker_id,
        locked_until = clock_timestamp() + interval '5 minutes',
        attempts = job.attempts + 1,
        updated_at = clock_timestamp()
    from candidates
    where job.id = candidates.id
    returning job.id, job.organization_id
  )
  select id, organization_id, '[]'::jsonb, null::text from claimed;
$$;
revoke all on function public.claim_portfolio_import_jobs(text, integer)
  from public, anon, authenticated;
grant execute on function public.claim_portfolio_import_jobs(text, integer)
  to service_role;

create or replace function public.process_portfolio_import_chunk(
  job_id uuid,
  worker_id text,
  chunk_size integer default 250
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  job public.portfolio_import_jobs%rowtype;
  source private.portfolio_import_payloads%rowtype;
  item record;
  imported_count integer := 0;
  skipped_count integer := 0;
  failed_count integer := 0;
  processed_count integer := 0;
  created_invoice_id uuid;
  imported_ids jsonb := '[]'::jsonb;
  terminal boolean;
begin
  select * into job from public.portfolio_import_jobs selected
  where selected.id = job_id
    and selected.status = 'processing'
    and selected.worker_id = process_portfolio_import_chunk.worker_id
    and selected.locked_until >= clock_timestamp()
  for update;
  if job.id is null then
    return jsonb_build_object('accepted', false, 'status', 'lease_lost');
  end if;
  select * into source from private.portfolio_import_payloads payload
  where payload.job_id = job.id for update;
  if source.job_id is null then
    update public.portfolio_import_jobs set
      status = 'failed', last_error = 'El payload privado no existe.',
      worker_id = null, locked_until = null, updated_at = clock_timestamp()
    where id = job.id;
    return jsonb_build_object('accepted', false, 'status', 'failed');
  end if;

  for item in
    select value, ordinality::integer as row_number
    from jsonb_array_elements(source.payload) with ordinality
    where ordinality > job.processed_rows
    order by ordinality
    limit greatest(1, least(chunk_size, 500))
  loop
    processed_count := processed_count + 1;
    begin
      if not exists (
        select 1 from public.clients client
        where client.id = (item.value->>'clientId')::uuid
          and client.organization_id = job.organization_id
          and client.deleted_at is null
      ) or (item.value->>'amount')::numeric <= 0
        or (item.value->>'dueAt')::date < (item.value->>'issuedAt')::date
        or length(trim(item.value->>'number')) = 0 then
        raise exception 'Fila inválida o cliente inexistente.';
      end if;
      created_invoice_id := null;
      insert into public.invoices (
        id, organization_id, client_id, number, issued_at, due_at,
        currency, original_amount, outstanding_amount
      ) values (
        gen_random_uuid(), job.organization_id,
        (item.value->>'clientId')::uuid, item.value->>'number',
        (item.value->>'issuedAt')::date, (item.value->>'dueAt')::date,
        source.currency, (item.value->>'amount')::numeric,
        (item.value->>'amount')::numeric
      )
      on conflict (organization_id, number) do nothing
      returning id into created_invoice_id;
      if created_invoice_id is null then
        skipped_count := skipped_count + 1;
      else
        imported_count := imported_count + 1;
        imported_ids := imported_ids || jsonb_build_array(created_invoice_id);
      end if;
    exception when others then
      failed_count := failed_count + 1;
      insert into public.portfolio_import_job_errors (
        organization_id, job_id, row_number, code, detail
      ) values (
        job.organization_id, job.id, item.row_number,
        'invalid_row', left(sqlerrm, 500)
      ) on conflict (job_id, row_number) do nothing;
    end;
  end loop;
  terminal := job.processed_rows + processed_count >= job.total_rows;
  update public.portfolio_import_jobs updated
  set status = case when terminal then 'completed' else 'queued' end,
      processed_rows = updated.processed_rows + processed_count,
      imported_rows = updated.imported_rows + imported_count,
      skipped_rows = updated.skipped_rows + skipped_count,
      failed_rows = updated.failed_rows + failed_count,
      worker_id = null, locked_until = null,
      updated_at = clock_timestamp()
  where updated.id = job.id
  returning * into job;
  if imported_count > 0 then
    insert into public.outbox_events (
      organization_id, aggregate_type, aggregate_id, event_type,
      event_version, payload
    ) values (
      job.organization_id, 'portfolio_import', job.id, 'invoices.imported', 1,
      jsonb_build_object(
        'importId', job.id, 'count', imported_count,
        'invoiceIds', imported_ids, 'currency', source.currency
      )
    );
  end if;
  if terminal then
    delete from private.portfolio_import_payloads payload
    where payload.job_id = job.id;
    insert into public.audit_events (
      organization_id, actor_id, entity_type, entity_id, action, metadata
    ) values (
      job.organization_id, job.created_by, 'portfolio_import', job.id,
      'completed', jsonb_build_object(
        'processed', job.processed_rows, 'imported', job.imported_rows,
        'skipped', job.skipped_rows, 'failed', job.failed_rows
      )
    );
  end if;
  return jsonb_build_object(
    'accepted', true, 'status', job.status,
    'processedRows', job.processed_rows, 'totalRows', job.total_rows
  );
end;
$$;
revoke all on function public.process_portfolio_import_chunk(
  uuid, text, integer
) from public, anon, authenticated;
grant execute on function public.process_portfolio_import_chunk(
  uuid, text, integer
) to service_role;

create or replace function public.cancel_portfolio_import(
  requested_job_id uuid,
  reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
begin
  if current_org_id is null
    or public.current_member_role() not in ('owner', 'admin')
    or length(trim(coalesce(reason, ''))) < 10 then
    raise exception using errcode = 'CCFOR',
      message = 'No se puede cancelar la importación.';
  end if;
  update public.portfolio_import_jobs set
    status = 'cancelled', last_error = trim(reason),
    worker_id = null, locked_until = null, updated_at = clock_timestamp()
  where id = requested_job_id and organization_id = current_org_id
    and status in ('queued', 'processing');
  if not found then
    raise exception using errcode = 'CCNFD',
      message = 'La importación activa no existe.';
  end if;
  delete from private.portfolio_import_payloads
  where job_id = requested_job_id and organization_id = current_org_id;
end;
$$;
revoke all on function public.cancel_portfolio_import(uuid, text)
  from public, anon;
grant execute on function public.cancel_portfolio_import(uuid, text)
  to authenticated;
