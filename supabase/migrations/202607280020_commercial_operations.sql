-- migration-mode: expand

create table public.sales_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  client_id uuid not null,
  salesperson_id uuid references public.profiles(id) on delete set null,
  number text not null,
  amount numeric(18, 4) not null check (amount > 0),
  currency text not null,
  status text not null default 'pending_approval' check (
    status in (
      'pending_approval', 'approved', 'rejected', 'fulfilled', 'cancelled'
    )
  ),
  rationale text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (organization_id, number),
  foreign key (client_id, organization_id, currency)
    references public.clients(id, organization_id, credit_currency)
    on delete restrict
);

create table public.client_activity_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  client_id uuid not null,
  event_type text not null,
  entity_type text not null,
  entity_id uuid not null,
  title text not null,
  detail text not null,
  actor_id uuid references auth.users(id),
  occurred_at timestamptz not null default clock_timestamp(),
  foreign key (client_id, organization_id)
    references public.clients(id, organization_id) on delete cascade
);

create table public.secure_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  client_id uuid not null,
  invoice_id uuid,
  kind text not null check (
    kind in ('invoice', 'statement', 'privacy_export')
  ),
  file_name text not null,
  storage_path text,
  status text not null default 'pending' check (
    status in ('pending', 'ready', 'failed', 'expired')
  ),
  expires_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (client_id, organization_id)
    references public.clients(id, organization_id) on delete cascade,
  foreign key (invoice_id, organization_id)
    references public.invoices(id, organization_id) on delete cascade
);

create table public.portfolio_import_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  file_name text not null,
  status text not null default 'queued' check (
    status in ('queued', 'processing', 'completed', 'failed', 'cancelled')
  ),
  total_rows integer not null default 0 check (total_rows >= 0),
  processed_rows integer not null default 0 check (processed_rows >= 0),
  imported_rows integer not null default 0 check (imported_rows >= 0),
  failed_rows integer not null default 0 check (failed_rows >= 0),
  currency text not null,
  payload jsonb not null,
  idempotency_key text not null,
  worker_id text,
  locked_until timestamptz,
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint portfolio_import_jobs_idempotency_unique
    unique (organization_id, idempotency_key)
);

create table public.message_template_drafts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id)
    on delete cascade,
  name text not null,
  language text not null,
  category text not null,
  body text not null,
  variables text[] not null default '{}',
  status text not null default 'draft' check (
    status in ('draft', 'pending_provider', 'approved', 'rejected')
  ),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (organization_id, name, language)
);

create index sales_orders_status_idx
  on public.sales_orders (organization_id, status, created_at desc);
create index sales_orders_number_search_idx
  on public.sales_orders using gin (lower(number) gin_trgm_ops);
create index audit_events_action_search_idx
  on public.audit_events using gin (lower(action) gin_trgm_ops);
create index client_activity_events_timeline_idx
  on public.client_activity_events
    (organization_id, client_id, occurred_at desc, id desc);
create index secure_documents_client_idx
  on public.secure_documents (organization_id, client_id, created_at desc);
create index portfolio_import_jobs_recent_idx
  on public.portfolio_import_jobs (organization_id, created_at desc);

alter table public.sales_orders enable row level security;
alter table public.client_activity_events enable row level security;
alter table public.secure_documents enable row level security;
alter table public.portfolio_import_jobs enable row level security;
alter table public.message_template_drafts enable row level security;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'sales_orders', 'client_activity_events', 'secure_documents',
    'portfolio_import_jobs', 'message_template_drafts'
  ] loop
    execute format(
      'create policy "members read %1$s" on public.%1$I for select
       to authenticated using (
         organization_id = public.current_organization_id()
       )',
      table_name
    );
    execute format(
      'revoke insert, update, delete on public.%I from authenticated',
      table_name
    );
    execute format('grant select on public.%I to authenticated', table_name);
  end loop;
end;
$$;

create or replace function public.execute_commercial_command(
  command_type text,
  requested_payload jsonb,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
-- Event contract anchors:
-- 'sales-order.created', 1,
-- 'sales-order.approved', 1,
-- 'sales-order.rejected', 1,
-- 'client.salesperson-assigned', 1,
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  member_role public.member_role := public.current_member_role();
  request_hash text;
  stored public.idempotency_keys%rowtype;
  selected_client public.clients%rowtype;
  selected_order public.sales_orders%rowtype;
  entity_id uuid;
  event_type text;
  response jsonb;
  requested_salesperson_id uuid;
  committed_amount numeric(18, 4);
  outstanding_amount numeric(18, 4);
begin
  if current_org_id is null or current_actor_id is null then
    raise exception using errcode = 'CCFOR',
      message = 'La sesión no pertenece a una organización.';
  end if;
  if command_type not in (
    'create_sales_order', 'review_sales_order', 'assign_client_salesperson'
  ) or length(trim(coalesce(idempotency_key, ''))) < 8
    or jsonb_typeof(requested_payload) is distinct from 'object' then
    raise exception using errcode = 'CCVAL',
      message = 'El comando comercial no es válido.';
  end if;
  request_hash := encode(
    digest(concat_ws('|', command_type, requested_payload::text), 'sha256'),
    'hex'
  );
  insert into public.idempotency_keys (
    organization_id, key, operation, request_hash, locked_at
  ) values (
    current_org_id, idempotency_key, command_type, request_hash, now()
  ) on conflict on constraint idempotency_keys_organization_key_unique
    do nothing;
  select * into stored from public.idempotency_keys key
  where key.organization_id = current_org_id
    and key.key = idempotency_key
  for update;
  if stored.operation <> command_type or stored.request_hash <> request_hash then
    raise exception using errcode = 'CCIDM',
      message = 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored.completed_at is not null then return stored.response_body; end if;

  if command_type = 'create_sales_order' then
    select * into selected_client from public.clients client
    where client.id = (requested_payload->>'clientId')::uuid
      and client.organization_id = current_org_id
      and client.deleted_at is null
    for update;
    if not found then
      raise exception using errcode = 'CCNFD',
        message = 'El cliente no existe.';
    end if;
    if member_role not in ('owner', 'admin', 'sales')
      or length(trim(coalesce(requested_payload->>'number', ''))) < 3
      or coalesce((requested_payload->>'amount')::numeric, 0) <= 0
      or requested_payload->>'currency' <> selected_client.credit_currency then
      raise exception using errcode = 'CCVAL',
        message = 'Los datos del pedido no son válidos.';
    end if;
    insert into public.sales_orders (
      organization_id, client_id, salesperson_id, number, amount, currency,
      created_by
    ) values (
      current_org_id, selected_client.id,
      coalesce(selected_client.salesperson_id, current_actor_id),
      trim(requested_payload->>'number'),
      (requested_payload->>'amount')::numeric,
      requested_payload->>'currency', current_actor_id
    ) returning * into selected_order;
    entity_id := selected_order.id;
    event_type := 'sales-order.created';
    response := jsonb_build_object(
      'orderId', entity_id, 'status', selected_order.status
    );
  elsif command_type = 'review_sales_order' then
    if member_role not in ('owner', 'admin') then
      raise exception using errcode = 'CCFOR',
        message = 'Solo administradores pueden aprobar pedidos.';
    end if;
    select * into selected_order from public.sales_orders orders
    where orders.id = (requested_payload->>'orderId')::uuid
      and orders.organization_id = current_org_id
      and orders.status = 'pending_approval'
    for update;
    if not found then
      raise exception using errcode = 'CCNFD',
        message = 'El pedido pendiente no existe.';
    end if;
    if requested_payload->>'decision' not in ('approve', 'reject')
      or length(trim(coalesce(requested_payload->>'rationale', ''))) < 10 then
      raise exception using errcode = 'CCVAL',
        message = 'Registra una decisión y sustento válidos.';
    end if;
    if requested_payload->>'decision' = 'approve' then
      select * into selected_client from public.clients client
      where client.id = selected_order.client_id
        and client.organization_id = current_org_id
      for update;
      select coalesce(sum(invoice.outstanding_amount), 0)
        into outstanding_amount
      from public.invoices invoice
      where invoice.organization_id = current_org_id
        and invoice.client_id = selected_order.client_id
        and invoice.status in ('pending', 'promised')
        and invoice.deleted_at is null;
      select coalesce(sum(orders.amount), 0) into committed_amount
      from public.sales_orders orders
      where orders.organization_id = current_org_id
        and orders.client_id = selected_order.client_id
        and orders.status = 'approved';
      if outstanding_amount + committed_amount + selected_order.amount
        > selected_client.credit_limit then
        raise exception using errcode = 'CCVAL',
          message = 'El pedido supera el crédito disponible.';
      end if;
    end if;
    update public.sales_orders set
      status = case when requested_payload->>'decision' = 'approve'
        then 'approved' else 'rejected' end,
      rationale = trim(requested_payload->>'rationale'),
      reviewed_by = current_actor_id,
      reviewed_at = clock_timestamp(),
      updated_at = clock_timestamp()
    where id = selected_order.id
    returning * into selected_order;
    entity_id := selected_order.id;
    event_type := case when selected_order.status = 'approved'
      then 'sales-order.approved' else 'sales-order.rejected' end;
    response := jsonb_build_object(
      'orderId', entity_id, 'status', selected_order.status
    );
  else
    if member_role not in ('owner', 'admin') then
      raise exception using errcode = 'CCFOR',
        message = 'Solo administradores pueden asignar vendedores.';
    end if;
    requested_salesperson_id :=
      nullif(requested_payload->>'salespersonId', '')::uuid;
    if requested_salesperson_id is not null and not exists (
      select 1 from public.profiles profile
      where profile.id = requested_salesperson_id
        and profile.organization_id = current_org_id
        and profile.role in ('sales', 'collector', 'admin', 'owner')
    ) then
      raise exception using errcode = 'CCNFD',
        message = 'El vendedor no pertenece a la organización.';
    end if;
    update public.clients set
      salesperson_id = requested_salesperson_id,
      updated_at = clock_timestamp()
    where id = (requested_payload->>'clientId')::uuid
      and organization_id = current_org_id and deleted_at is null
    returning id into entity_id;
    if entity_id is null then
      raise exception using errcode = 'CCNFD',
        message = 'El cliente no existe.';
    end if;
    event_type := 'client.salesperson-assigned';
    response := jsonb_build_object(
      'clientId', entity_id,
      'salespersonId', requested_salesperson_id
    );
  end if;

  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id,
    case when command_type = 'assign_client_salesperson'
      then 'client' else 'sales_order' end,
    entity_id, command_type, requested_payload - 'rationale'
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id,
    case when command_type = 'assign_client_salesperson'
      then 'client' else 'sales_order' end,
    entity_id, event_type, 1,
    response || jsonb_build_object(
      'clientId', coalesce(
        requested_payload->>'clientId', selected_order.client_id::text
      )
    )
  );
  insert into public.client_activity_events (
    organization_id, client_id, event_type, entity_type, entity_id,
    title, detail, actor_id
  ) values (
    current_org_id,
    coalesce(
      nullif(requested_payload->>'clientId', '')::uuid,
      selected_order.client_id
    ),
    event_type,
    case when command_type = 'assign_client_salesperson'
      then 'client' else 'sales_order' end,
    entity_id,
    case when command_type = 'create_sales_order' then 'Pedido registrado'
      when command_type = 'review_sales_order' then 'Pedido revisado'
      else 'Responsable comercial actualizado' end,
    coalesce(nullif(requested_payload->>'rationale', ''), event_type),
    current_actor_id
  );
  update public.idempotency_keys set
    response_status = 200, response_body = response,
    completed_at = clock_timestamp(), locked_at = null
  where organization_id = current_org_id and key = idempotency_key;
  return response;
end;
$$;

create or replace function public.commercial_workspace()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_user_id uuid := auth.uid();
  organization_today date;
begin
  if current_org_id is null then
    raise exception using errcode = 'CCFOR',
      message = 'La sesión no pertenece a una organización.';
  end if;
  select (clock_timestamp() at time zone timezone)::date
    into organization_today
  from public.organizations where id = current_org_id;
  return jsonb_build_object(
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', orders.id, 'clientId', orders.client_id,
        'salespersonId', orders.salesperson_id, 'number', orders.number,
        'amount', orders.amount, 'currency', orders.currency,
        'status', orders.status, 'rationale', orders.rationale,
        'reviewedBy', orders.reviewed_by, 'reviewedAt', orders.reviewed_at,
        'createdAt', orders.created_at
      ) order by orders.created_at desc)
      from (select * from public.sales_orders
        where organization_id = current_org_id
        order by created_at desc limit 200) orders
    ), '[]'::jsonb),
    'notifications', coalesce((
      select jsonb_agg(notification.payload order by notification.sort_at desc)
      from (
        select invoice.due_at::timestamptz as sort_at,
          jsonb_build_object(
            'id', 'invoice:' || invoice.id, 'kind', 'invoice',
            'severity', case when organization_today - invoice.due_at > 30
              then 'critical' else 'warning' end,
            'title', 'Factura vencida ' || invoice.number,
            'detail', client.legal_name, 'entityId', invoice.id,
            'createdAt', invoice.due_at
          ) payload
        from public.invoices invoice join public.clients client
          on client.id = invoice.client_id
        where invoice.organization_id = current_org_id
          and invoice.status in ('pending', 'promised')
          and invoice.due_at < organization_today
          and invoice.deleted_at is null
        union all
        select promise.promised_for::timestamptz,
          jsonb_build_object(
            'id', 'promise:' || promise.id, 'kind', 'promise',
            'severity', 'critical', 'title', 'Promesa vencida',
            'detail', invoice.number, 'entityId', promise.id,
            'createdAt', promise.promised_for
          )
        from public.payment_promises promise join public.invoices invoice
          on invoice.id = promise.invoice_id
        where promise.organization_id = current_org_id
          and promise.kept is null
          and promise.promised_for < organization_today
        order by sort_at desc limit 100
      ) notification
    ), '[]'::jsonb),
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', document.id, 'clientId', document.client_id,
        'invoiceId', document.invoice_id, 'kind', document.kind,
        'fileName', document.file_name, 'status', document.status,
        'expiresAt', document.expires_at, 'createdAt', document.created_at
      ) order by document.created_at desc)
      from (select * from public.secure_documents
        where organization_id = current_org_id
        order by created_at desc limit 100) document
    ), '[]'::jsonb),
    'audit', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', audit.id, 'actorName', coalesce(profile.full_name, 'Sistema'),
        'entityType', audit.entity_type, 'entityId', audit.entity_id,
        'action', audit.action, 'createdAt', audit.created_at
      ) order by audit.created_at desc)
      from (select * from public.audit_events
        where organization_id = current_org_id
        order by created_at desc limit 100) audit
      left join public.profiles profile on profile.id = audit.actor_id
    ), '[]'::jsonb),
    'importJobs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', job.id, 'fileName', job.file_name, 'status', job.status,
        'totalRows', job.total_rows, 'processedRows', job.processed_rows,
        'importedRows', job.imported_rows, 'failedRows', job.failed_rows,
        'createdAt', job.created_at
      ) order by job.created_at desc)
      from (select * from public.portfolio_import_jobs
        where organization_id = current_org_id
        order by created_at desc limit 50) job
    ), '[]'::jsonb),
    'templateDrafts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', draft.id, 'name', draft.name, 'language', draft.language,
        'category', draft.category, 'body', draft.body,
        'variables', draft.variables, 'status', draft.status,
        'updatedAt', draft.updated_at
      ) order by draft.updated_at desc)
      from (select * from public.message_template_drafts
        where organization_id = current_org_id
        order by updated_at desc limit 100) draft
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.execute_commercial_command(text, jsonb, text)
  from public, anon;
grant execute on function public.execute_commercial_command(text, jsonb, text)
  to authenticated;
revoke all on function public.commercial_workspace() from public, anon;
grant execute on function public.commercial_workspace() to authenticated;

create or replace function public.request_secure_document(
  requested_client_id uuid,
  requested_invoice_id uuid default null,
  document_kind text default 'statement',
  idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
-- Event contract anchor:
-- 'secure-document.requested', 1,
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  document public.secure_documents%rowtype;
  existing_id uuid;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception using errcode = 'CCFOR',
      message = 'La sesión no pertenece a una organización.';
  end if;
  if document_kind not in ('invoice', 'statement', 'privacy_export')
    or length(trim(coalesce(idempotency_key, ''))) < 8 then
    raise exception using errcode = 'CCVAL',
      message = 'La solicitud de documento no es válida.';
  end if;
  if not exists (
    select 1 from public.clients client
    where client.id = requested_client_id
      and client.organization_id = current_org_id
      and client.deleted_at is null
  ) or (
    requested_invoice_id is not null and not exists (
      select 1 from public.invoices invoice
      where invoice.id = requested_invoice_id
        and invoice.client_id = requested_client_id
        and invoice.organization_id = current_org_id
        and invoice.deleted_at is null
    )
  ) then
    raise exception using errcode = 'CCNFD',
      message = 'El cliente o la factura no existe.';
  end if;
  select audit.entity_id into existing_id
  from public.audit_events audit
  where audit.organization_id = current_org_id
    and audit.action = 'secure_document_requested'
    and audit.metadata->>'idempotencyKey' = idempotency_key;
  if existing_id is not null then
    return jsonb_build_object('documentId', existing_id, 'duplicate', true);
  end if;
  insert into public.secure_documents (
    organization_id, client_id, invoice_id, kind, file_name, created_by
  ) values (
    current_org_id, requested_client_id, requested_invoice_id, document_kind,
    document_kind || '-' || to_char(clock_timestamp(), 'YYYYMMDD-HH24MISS')
      || '.pdf',
    current_actor_id
  ) returning * into document;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'secure_document', document.id,
    'secure_document_requested',
    jsonb_build_object('idempotencyKey', idempotency_key)
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id, 'secure_document', document.id,
    'secure-document.requested', 1,
    jsonb_build_object(
      'documentId', document.id, 'clientId', requested_client_id,
      'invoiceId', requested_invoice_id, 'kind', document_kind
    )
  );
  return jsonb_build_object('documentId', document.id, 'duplicate', false);
end;
$$;

revoke all on function public.request_secure_document(
  uuid, uuid, text, text
) from public, anon;
grant execute on function public.request_secure_document(
  uuid, uuid, text, text
) to authenticated;

create or replace function public.save_message_template_draft(
  template_name text,
  template_language text,
  template_category text,
  template_body text,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
-- Event contract anchor:
-- 'message-template.draft-saved', 1,
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  draft public.message_template_drafts%rowtype;
  template_variables text[];
  existing_id uuid;
begin
  if current_org_id is null or current_actor_id is null
    or public.current_member_role() not in ('owner', 'admin') then
    raise exception using errcode = 'CCFOR',
      message = 'Solo administradores pueden editar plantillas.';
  end if;
  if template_name !~ '^[a-z][a-z0-9_]{2,79}$'
    or template_language !~ '^[a-z]{2}_[A-Z]{2}$'
    or template_category not in ('UTILITY', 'AUTHENTICATION', 'MARKETING')
    or length(trim(coalesce(template_body, ''))) not between 10 and 2000
    or length(trim(coalesce(idempotency_key, ''))) < 8 then
    raise exception using errcode = 'CCVAL',
      message = 'La plantilla no tiene un formato válido.';
  end if;
  select audit.entity_id into existing_id
  from public.audit_events audit
  where audit.organization_id = current_org_id
    and audit.action = 'draft_saved'
    and audit.metadata->>'idempotencyKey' = idempotency_key;
  if existing_id is not null then
    return jsonb_build_object(
      'templateId', existing_id, 'status', 'draft', 'duplicate', true
    );
  end if;
  select coalesce(array_agg(distinct match[1]), '{}') into template_variables
  from regexp_matches(
    template_body, '\{\{([a-zA-Z0-9_]+)\}\}', 'g'
  ) match;
  insert into public.message_template_drafts (
    organization_id, name, language, category, body, variables, created_by
  ) values (
    current_org_id, template_name, template_language, template_category,
    trim(template_body), template_variables, current_actor_id
  )
  on conflict (organization_id, name, language) do update set
    category = excluded.category, body = excluded.body,
    variables = excluded.variables, status = 'draft',
    updated_at = clock_timestamp()
  returning * into draft;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'message_template', draft.id,
    'draft_saved', jsonb_build_object(
      'name', draft.name, 'language', draft.language,
      'idempotencyKey', idempotency_key
    )
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id, 'message_template', draft.id,
    'message-template.draft-saved', 1,
    jsonb_build_object(
      'templateId', draft.id, 'name', draft.name,
      'language', draft.language, 'variables', draft.variables
    )
  );
  return jsonb_build_object('templateId', draft.id, 'status', draft.status);
end;
$$;

revoke all on function public.save_message_template_draft(
  text, text, text, text, text
) from public, anon;
grant execute on function public.save_message_template_draft(
  text, text, text, text, text
) to authenticated;

create or replace function public.global_workspace_search(
  search_text text,
  result_limit integer default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  normalized text := lower(trim(coalesce(search_text, '')));
begin
  if current_org_id is null then
    raise exception using errcode = 'CCFOR',
      message = 'La sesión no pertenece a una organización.';
  end if;
  if length(normalized) < 2 or length(normalized) > 200
    or result_limit not between 1 and 50 then
    raise exception using errcode = 'CCVAL',
      message = 'La búsqueda debe tener entre 2 y 200 caracteres.';
  end if;
  return coalesce((
    select jsonb_agg(result.payload order by result.rank, result.occurred_at desc)
    from (
      select 1 as rank, client.created_at as occurred_at,
        jsonb_build_object(
          'key', 'client:' || client.id, 'kind', 'client',
          'title', client.legal_name,
          'detail', coalesce(client.tax_id, ''),
          'occurredAt', client.created_at
        ) payload
      from public.clients client
      where client.organization_id = current_org_id
        and client.deleted_at is null
        and (
          lower(client.legal_name) like '%' || normalized || '%'
          or lower(coalesce(client.tax_id, '')) like '%' || normalized || '%'
          or lower(coalesce(client.contact_name, ''))
            like '%' || normalized || '%'
        )
      union all
      select 2, invoice.created_at,
        jsonb_build_object(
          'key', 'invoice:' || invoice.id, 'kind', 'invoice',
          'title', invoice.number, 'detail', invoice.status,
          'occurredAt', invoice.created_at
        )
      from public.invoices invoice
      where invoice.organization_id = current_org_id
        and invoice.deleted_at is null
        and lower(invoice.number) like '%' || normalized || '%'
      union all
      select 3, orders.created_at,
        jsonb_build_object(
          'key', 'order:' || orders.id, 'kind', 'order',
          'title', orders.number, 'detail', orders.status,
          'occurredAt', orders.created_at
        )
      from public.sales_orders orders
      where orders.organization_id = current_org_id
        and lower(orders.number) like '%' || normalized || '%'
      union all
      select 4, audit.created_at,
        jsonb_build_object(
          'key', 'audit:' || audit.id, 'kind', 'audit',
          'title', audit.action, 'detail', audit.entity_type,
          'occurredAt', audit.created_at
        )
      from public.audit_events audit
      where audit.organization_id = current_org_id
        and (
          lower(audit.action) like '%' || normalized || '%'
          or lower(audit.entity_type) like '%' || normalized || '%'
        )
      order by rank, occurred_at desc
      limit result_limit
    ) result
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.global_workspace_search(text, integer)
  from public, anon;
grant execute on function public.global_workspace_search(text, integer)
  to authenticated;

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
begin
  if current_org_id is null or current_actor_id is null then
    raise exception using errcode = 'CCFOR',
      message = 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin', 'collector') then
    raise exception using errcode = 'CCFOR',
      message = 'El rol no puede importar facturas.';
  end if;
  if jsonb_typeof(invoices) <> 'array'
    or jsonb_array_length(invoices) < 250
    or jsonb_array_length(invoices) > 10000 then
    raise exception using errcode = 'CCVAL',
      message = 'La cola admite entre 250 y 10000 facturas.';
  end if;
  if length(trim(coalesce(file_name, ''))) < 3
    or length(trim(coalesce(idempotency_key, ''))) < 8 then
    raise exception using errcode = 'CCVAL',
      message = 'El archivo y la clave idempotente son obligatorios.';
  end if;
  if not exists (
    select 1 from public.organizations organization
    where organization.id = current_org_id
      and organization.currency = enqueue_portfolio_import.currency
  ) then
    raise exception using errcode = 'CCVAL',
      message = 'La moneda no corresponde a la organización.';
  end if;

  insert into public.portfolio_import_jobs (
    organization_id, file_name, total_rows, currency, payload,
    idempotency_key, created_by
  ) values (
    current_org_id, trim(file_name), jsonb_array_length(invoices),
    currency, invoices, idempotency_key, current_actor_id
  )
  on conflict on constraint portfolio_import_jobs_idempotency_unique do nothing
  returning * into job;
  if job.id is null then
    inserted := false;
    select * into job from public.portfolio_import_jobs existing
    where existing.organization_id = current_org_id
      and existing.idempotency_key = enqueue_portfolio_import.idempotency_key;
  end if;

  if inserted then
    insert into public.audit_events (
      organization_id, actor_id, entity_type, entity_id, action, metadata
    ) values (
      current_org_id, current_actor_id, 'portfolio_import', job.id, 'queued',
      jsonb_build_object('fileName', job.file_name, 'rows', job.total_rows)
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
    'jobId', job.id, 'status', job.status, 'duplicate', not inserted
  );
end;
$$;

revoke all on function public.enqueue_portfolio_import(
  jsonb, text, text, text
) from public, anon;
grant execute on function public.enqueue_portfolio_import(
  jsonb, text, text, text
) to authenticated;

create or replace function public.claim_portfolio_import_jobs(
  worker_id text,
  batch_size integer default 5
)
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
    returning job.id, job.organization_id, job.payload, job.currency
  )
  select id, organization_id, payload, currency from claimed;
$$;

revoke all on function public.claim_portfolio_import_jobs(text, integer)
  from public, anon, authenticated;
grant execute on function public.claim_portfolio_import_jobs(text, integer)
  to service_role;

create or replace function public.complete_portfolio_import_job(
  job_id uuid,
  worker_id text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  job public.portfolio_import_jobs%rowtype;
  item jsonb;
  imported_count integer := 0;
  processed_count integer := 0;
  created_invoice_id uuid;
  imported_ids jsonb := '[]'::jsonb;
begin
  select * into job
  from public.portfolio_import_jobs selected
  where selected.id = job_id
    and selected.status = 'processing'
    and selected.worker_id = complete_portfolio_import_job.worker_id
    and selected.locked_until >= clock_timestamp()
  for update;
  if job.id is null then return false; end if;

  begin
    for item in select value from jsonb_array_elements(job.payload)
    loop
      if not exists (
        select 1 from public.clients client
        where client.id = (item->>'clientId')::uuid
          and client.organization_id = job.organization_id
          and client.deleted_at is null
      ) or (item->>'amount')::numeric <= 0
        or (item->>'dueAt')::date < (item->>'issuedAt')::date
        or length(trim(item->>'number')) = 0 then
        raise exception 'Una factura importada contiene datos inválidos.';
      end if;
      created_invoice_id := null;
      insert into public.invoices (
        id, organization_id, client_id, number, issued_at, due_at,
        currency, original_amount, outstanding_amount
      ) values (
        gen_random_uuid(), job.organization_id, (item->>'clientId')::uuid,
        item->>'number', (item->>'issuedAt')::date, (item->>'dueAt')::date,
        job.currency, (item->>'amount')::numeric, (item->>'amount')::numeric
      )
      on conflict (organization_id, number) do nothing
      returning id into created_invoice_id;
      processed_count := processed_count + 1;
      if created_invoice_id is not null then
        imported_count := imported_count + 1;
        imported_ids := imported_ids || jsonb_build_array(created_invoice_id);
      end if;
    end loop;
  exception when others then
    update public.portfolio_import_jobs failed
    set status = 'failed', processed_rows = 0, imported_rows = 0,
        failed_rows = failed.total_rows, last_error = left(sqlerrm, 1000),
        worker_id = null, locked_until = null, payload = '[]'::jsonb,
        updated_at = clock_timestamp()
    where failed.id = job.id;
    return false;
  end;

  update public.portfolio_import_jobs completed
  set status = 'completed', processed_rows = processed_count,
      imported_rows = imported_count,
      failed_rows = processed_count - imported_count,
      worker_id = null, locked_until = null, payload = '[]'::jsonb,
      updated_at = clock_timestamp()
  where completed.id = job.id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    job.organization_id, job.created_by, 'portfolio_import', job.id,
    'completed', jsonb_build_object(
      'processed', processed_count, 'imported', imported_count
    )
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    job.organization_id, 'portfolio_import', job.id, 'invoices.imported', 1,
    jsonb_build_object(
      'importId', job.id, 'count', imported_count,
      'invoiceIds', imported_ids, 'currency', job.currency
    )
  );
  return true;
end;
$$;

revoke all on function public.complete_portfolio_import_job(uuid, text)
  from public, anon, authenticated;
grant execute on function public.complete_portfolio_import_job(uuid, text)
  to service_role;

-- Extiende la cronología existente sin reescribir los hechos financieros.
-- Cada decisión comercial se conserva como un evento append-only con cursor estable.
create or replace function public.client_activity_page_v2(
  requested_client_id uuid,
  cursor_occurred_at timestamptz default null,
  cursor_key text default null,
  page_size integer default 25
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  legacy_response jsonb;
  response jsonb;
begin
  legacy_response := public.client_activity_page(
    requested_client_id, cursor_occurred_at, cursor_key, page_size
  );

  with legacy as not materialized (
    select
      (item->>'occurredAt')::timestamptz as occurred_at,
      item->>'key' as event_key,
      item as payload
    from jsonb_array_elements(legacy_response->'items') item
  ),
  event_page_plus as not materialized (
    select
      event.occurred_at,
      'commercial_event:' || event.id::text as event_key,
      jsonb_build_object(
        'id', event.id,
        'key', 'commercial_event:' || event.id::text,
        'kind', 'commercial_event',
        'occurredAt', event.occurred_at,
        'title', event.title,
        'detail', event.detail,
        'status', event.event_type
      ) as payload
    from public.client_activity_events event
    where event.organization_id = current_org_id
      and event.client_id = requested_client_id
      and (
        cursor_occurred_at is null
        or (event.occurred_at, 'commercial_event:' || event.id::text)
          < (cursor_occurred_at, cursor_key)
      )
    order by event.occurred_at desc, event.id desc
    limit page_size + 1
  ),
  combined as not materialized (
    select occurred_at, event_key, payload from legacy
    union all
    select occurred_at, event_key, payload from event_page_plus
  ),
  visible as not materialized (
    select occurred_at, event_key, payload
    from combined
    order by occurred_at desc, event_key desc
    limit page_size
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(payload order by occurred_at desc, event_key desc)
      from visible
    ), '[]'::jsonb),
    'hasMore',
      coalesce((legacy_response->>'hasMore')::boolean, false)
      or (select count(*) from combined) > page_size,
    'nextCursor', case
      when coalesce((legacy_response->>'hasMore')::boolean, false)
        or (select count(*) from combined) > page_size
      then (
        select jsonb_build_object(
          'occurredAt', occurred_at, 'key', event_key
        )
        from visible
        order by occurred_at, event_key
        limit 1
      )
      else null
    end
  )
  into response;

  return response;
end;
$$;

revoke all on function public.client_activity_page_v2(
  uuid, timestamptz, text, integer
) from public, anon;
grant execute on function public.client_activity_page_v2(
  uuid, timestamptz, text, integer
) to authenticated;
