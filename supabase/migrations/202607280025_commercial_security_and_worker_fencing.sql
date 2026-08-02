-- migration-mode: expand

alter table public.sales_orders
  add constraint sales_orders_number_length_check
    check (length(number) between 3 and 80) not valid,
  add constraint sales_orders_rationale_length_check
    check (rationale is null or length(rationale) <= 1000) not valid;

alter table public.portfolio_import_jobs
  add constraint portfolio_import_file_name_length_check
    check (length(file_name) between 3 and 255) not valid;

alter table private.portfolio_import_payloads
  add constraint portfolio_import_payload_size_check
    check (pg_column_size(payload) <= 20971520) not valid;

create or replace function private.enforce_sales_order_invoice_attribution()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  invoice_amount numeric(18, 4);
begin
  if new.status = 'fulfilled' then
    if new.invoice_id is null then
      raise exception using errcode = 'CCVAL',
        message = 'Un pedido facturado requiere una factura atribuida.';
    end if;
    select invoice.original_amount into invoice_amount
    from public.invoices invoice
    where invoice.id = new.invoice_id
      and invoice.organization_id = new.organization_id
      and invoice.client_id = new.client_id
      and invoice.currency = new.currency
      and invoice.deleted_at is null;
    if not found or abs(invoice_amount - new.amount) > 0.01 then
      raise exception using errcode = 'CCVAL',
        message = 'La factura debe atribuir exactamente el importe del pedido.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_sales_order_invoice_attribution()
  from public, anon, authenticated;
create trigger sales_orders_enforce_invoice_attribution
before insert or update of status, invoice_id on public.sales_orders
for each row execute function private.enforce_sales_order_invoice_attribution();

alter table public.secure_documents
  add column if not exists privacy_request_id uuid
    references public.privacy_requests(id) on delete restrict,
  add column if not exists worker_id text,
  add column if not exists locked_until timestamptz,
  add column if not exists lease_generation bigint not null default 0
    check (lease_generation >= 0);
alter table public.secure_documents
  drop constraint if exists secure_documents_status_check;
alter table public.secure_documents
  add constraint secure_documents_status_check check (
    status in (
      'pending', 'processing', 'ready', 'expiring',
      'failed', 'expired'
    )
  );
create index if not exists secure_documents_worker_queue_idx
  on public.secure_documents (status, locked_until, created_at)
  where status in ('pending', 'processing');
create index if not exists secure_documents_expiry_idx
  on public.secure_documents (expires_at)
  where status = 'ready';

alter table public.message_template_drafts
  add column if not exists worker_id text,
  add column if not exists locked_until timestamptz,
  add column if not exists lease_generation bigint not null default 0
    check (lease_generation >= 0),
  add column if not exists next_attempt_at timestamptz;
alter table public.message_template_drafts
  drop constraint if exists message_template_drafts_status_check;
alter table public.message_template_drafts
  add constraint message_template_drafts_status_check check (
    status in (
      'draft', 'pending_provider', 'processing_provider',
      'retry_scheduled', 'approved', 'rejected',
      'provider_rejected', 'dead_letter'
    )
  );
create index if not exists message_template_worker_queue_idx
  on public.message_template_drafts (status, next_attempt_at, locked_until)
  where status in (
    'pending_provider', 'processing_provider', 'retry_scheduled'
  );

alter table public.portfolio_import_jobs
  add column if not exists consecutive_failures integer not null default 0
    check (consecutive_failures between 0 and 20),
  add column if not exists lease_generation bigint not null default 0
    check (lease_generation >= 0);

drop policy if exists "members read secure_documents"
  on public.secure_documents;
create policy "authorized members read secure documents"
on public.secure_documents for select to authenticated
using (
  organization_id = public.current_organization_id()
  and (
    public.current_member_role() in ('owner', 'admin', 'collector')
    or (
      public.current_member_role() = 'sales'
      and kind <> 'privacy_export'
      and exists (
        select 1 from public.clients client
        where client.id = secure_documents.client_id
          and client.organization_id = secure_documents.organization_id
          and client.salesperson_id = auth.uid()
      )
    )
  )
  and (
    kind <> 'privacy_export'
    or public.current_member_role() in ('owner', 'admin')
  )
);

drop policy if exists "members read message_template_drafts"
  on public.message_template_drafts;
create policy "administrators read message template drafts"
on public.message_template_drafts for select to authenticated
using (
  organization_id = public.current_organization_id()
  and public.current_member_role() in ('owner', 'admin')
);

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
  member_role public.member_role := public.current_member_role();
  document public.secure_documents%rowtype;
  stored public.idempotency_keys%rowtype;
  selected_privacy_request_id uuid;
  request_hash text;
  response jsonb;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception using errcode = 'CCFOR',
      message = 'La sesión no pertenece a una organización.';
  end if;
  if document_kind not in ('invoice', 'statement', 'privacy_export')
    or length(trim(coalesce(idempotency_key, ''))) not between 8 and 200
    or (document_kind = 'invoice' and requested_invoice_id is null) then
    raise exception using errcode = 'CCVAL',
      message = 'La solicitud de documento no es válida.';
  end if;
  if member_role not in ('owner', 'admin', 'collector', 'sales') then
    raise exception using errcode = 'CCFOR',
      message = 'El rol no puede solicitar documentos.';
  end if;
  if not exists (
    select 1 from public.clients client
    where client.id = requested_client_id
      and client.organization_id = current_org_id
      and client.deleted_at is null
      and (
        member_role <> 'sales'
        or client.salesperson_id = current_actor_id
      )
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
  if document_kind = 'privacy_export' then
    if member_role not in ('owner', 'admin') then
      raise exception using errcode = 'CCFOR',
        message = 'Solo administradores pueden exportar datos personales.';
    end if;
    perform private.require_administrator_aal2();
    select privacy_request.id into selected_privacy_request_id
    from public.privacy_requests privacy_request
    where privacy_request.organization_id = current_org_id
      and privacy_request.subject_client_id = requested_client_id
      and privacy_request.request_type in ('access', 'portability', 'export')
      and privacy_request.status in ('open', 'reviewing')
      and privacy_request.identity_verified_at is not null
    order by privacy_request.updated_at desc, privacy_request.id desc
    limit 1
    for update;
    if selected_privacy_request_id is null then
      raise exception using errcode = 'CCFOR',
        message = 'La exportación exige una solicitud ARCO con identidad verificada.';
    end if;
  end if;
  request_hash := encode(digest(concat_ws(
    '|', requested_client_id, requested_invoice_id, document_kind,
    selected_privacy_request_id
  ), 'sha256'), 'hex');
  insert into public.idempotency_keys (
    organization_id, key, operation, request_hash, locked_at
  ) values (
    current_org_id, idempotency_key, 'request_secure_document',
    request_hash, clock_timestamp()
  ) on conflict on constraint idempotency_keys_organization_key_unique
    do nothing;
  select * into stored from public.idempotency_keys keys
  where keys.organization_id = current_org_id and keys.key = idempotency_key
  for update;
  if stored.operation <> 'request_secure_document'
    or stored.request_hash <> request_hash then
    raise exception using errcode = 'CCIDM',
      message = 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored.completed_at is not null then return stored.response_body; end if;
  insert into public.secure_documents (
    organization_id, client_id, invoice_id, kind, file_name,
    request_key, privacy_request_id, created_by
  ) values (
    current_org_id, requested_client_id, requested_invoice_id, document_kind,
    document_kind || '-' || to_char(clock_timestamp(), 'YYYYMMDD-HH24MISS')
      || '-' || left(idempotency_key, 8)
      || case when document_kind = 'privacy_export' then '.json' else '.pdf' end,
    idempotency_key, selected_privacy_request_id, current_actor_id
  ) returning * into document;
  response := jsonb_build_object(
    'documentId', document.id, 'status', document.status, 'duplicate', false
  );
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'secure_document', document.id,
    'secure_document_requested',
    jsonb_build_object(
      'kind', document_kind, 'invoiceId', requested_invoice_id,
      'privacyRequestId', selected_privacy_request_id
    )
  );
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id, 'secure_document', document.id,
    'secure-document.requested', 1,
    jsonb_build_object(
      'documentId', document.id, 'clientId', requested_client_id,
      'invoiceId', requested_invoice_id, 'kind', document_kind,
      'privacyRequestId', selected_privacy_request_id
    )
  );
  update public.idempotency_keys set
    response_status = 202, response_body = response,
    completed_at = clock_timestamp(), locked_at = null
  where organization_id = current_org_id and key = idempotency_key;
  return response;
end;
$$;

create or replace function public.authorize_secure_document_download(
  requested_document_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  member_role public.member_role := public.current_member_role();
  selected public.secure_documents%rowtype;
begin
  select * into selected from public.secure_documents document
  where document.id = requested_document_id
    and document.organization_id = current_org_id
    and document.status = 'ready'
    and document.expires_at > clock_timestamp()
    and (
      member_role in ('owner', 'admin', 'collector')
      or (
        member_role = 'sales'
        and document.kind <> 'privacy_export'
        and exists (
          select 1 from public.clients client
          where client.id = document.client_id
            and client.organization_id = current_org_id
            and client.salesperson_id = current_actor_id
        )
      )
    )
  for update;
  if not found then
    raise exception using errcode = 'CCNFD',
      message = 'El documento no existe o ya expiró.';
  end if;
  if selected.kind = 'privacy_export' then
    if member_role not in ('owner', 'admin') then
      raise exception using errcode = 'CCFOR',
        message = 'No puede descargar esta exportación.';
    end if;
    perform private.require_administrator_aal2();
  end if;
  update public.secure_documents set download_count = download_count + 1
  where id = selected.id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'secure_document', selected.id,
    'download_authorized', jsonb_build_object(
      'checksum', selected.checksum_sha256,
      'privacyRequestId', selected.privacy_request_id
    )
  );
  return jsonb_build_object(
    'storagePath', selected.storage_path, 'fileName', selected.file_name,
    'checksumSha256', selected.checksum_sha256,
    'expiresAt', selected.expires_at
  );
end;
$$;

create or replace function public.claim_secure_documents_v2(
  requested_worker_id text,
  batch_size integer default 10
)
returns table (
  document_id uuid,
  organization_id uuid,
  kind text,
  file_name text,
  lease_generation bigint,
  payload jsonb
)
language sql
security definer
set search_path = public
as $$
  with candidates as (
    select document.id
    from public.secure_documents document
    where (
      document.status = 'pending'
      or (
        document.status = 'processing'
        and document.locked_until < clock_timestamp()
      )
    )
      and document.processing_attempts < 5
    order by document.created_at
    for update skip locked
    limit greatest(1, least(batch_size, 25))
  ),
  claimed as (
    update public.secure_documents document
    set status = 'processing',
        worker_id = requested_worker_id,
        locked_until = clock_timestamp() + interval '5 minutes',
        lease_generation = document.lease_generation + 1,
        processing_attempts = document.processing_attempts + 1,
        processing_started_at = clock_timestamp()
    from candidates
    where document.id = candidates.id
    returning document.*
  )
  select document.id, document.organization_id, document.kind,
    document.file_name, document.lease_generation,
    case when document.kind = 'privacy_export' then
      jsonb_build_object(
        'schemaVersion', 1,
        'privacyRequestId', document.privacy_request_id,
        'client', to_jsonb(client),
        'invoices', coalesce((
          select jsonb_agg(to_jsonb(invoice) order by invoice.created_at)
          from public.invoices invoice
          where invoice.organization_id = document.organization_id
            and invoice.client_id = document.client_id
        ), '[]'::jsonb),
        'payments', coalesce((
          select jsonb_agg(to_jsonb(payment) order by payment.paid_at)
          from public.payments payment
          join public.invoices invoice on invoice.id = payment.invoice_id
          where payment.organization_id = document.organization_id
            and invoice.client_id = document.client_id
        ), '[]'::jsonb),
        'consentEvents', coalesce((
          select jsonb_agg(to_jsonb(consent) order by consent.recorded_at)
          from public.contact_consent_events consent
          where consent.organization_id = document.organization_id
            and consent.client_id = document.client_id
        ), '[]'::jsonb),
        'activity', coalesce((
          select jsonb_agg(to_jsonb(activity) order by activity.occurred_at)
          from public.client_activity_events activity
          where activity.organization_id = document.organization_id
            and activity.client_id = document.client_id
        ), '[]'::jsonb)
      )
    else jsonb_build_object(
      'clientName', client.legal_name, 'clientTaxId', client.tax_id,
      'invoiceNumber', invoice.number, 'issuedAt', invoice.issued_at,
      'dueAt', invoice.due_at, 'amount', invoice.original_amount,
      'currency', coalesce(invoice.currency, client.credit_currency),
      'informationalOnly', true
    ) end
  from claimed document
  join public.clients client on client.id = document.client_id
    and client.organization_id = document.organization_id
  left join public.invoices invoice on invoice.id = document.invoice_id
    and invoice.organization_id = document.organization_id;
$$;
revoke all on function public.claim_secure_documents(text, integer)
  from service_role;
revoke all on function public.complete_secure_document(
  uuid, boolean, text, text, bigint, text
) from service_role;
revoke all on function public.claim_secure_documents_v2(text, integer)
  from public, anon, authenticated;
grant execute on function public.claim_secure_documents_v2(text, integer)
  to service_role;

create or replace function public.complete_secure_document_v2(
  requested_document_id uuid,
  requested_worker_id text,
  requested_lease_generation bigint,
  succeeded boolean,
  retryable boolean default false,
  storage_path text default null,
  checksum_sha256 text default null,
  content_length bigint default null,
  failure_reason text default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  selected public.secure_documents%rowtype;
  target_status text;
begin
  select * into selected from public.secure_documents document
  where document.id = requested_document_id
    and document.status = 'processing'
    and document.worker_id = requested_worker_id
    and document.lease_generation = requested_lease_generation
    and document.locked_until >= clock_timestamp()
  for update;
  if not found then return 'lease_lost'; end if;
  if succeeded and (
    length(trim(coalesce(storage_path, ''))) < 3
    or checksum_sha256 !~ '^[0-9a-f]{64}$'
    or content_length <= 0
  ) then
    raise exception 'El documento generado no tiene evidencia válida.';
  end if;
  target_status := case
    when succeeded then 'ready'
    when retryable and selected.processing_attempts < 5 then 'pending'
    else 'failed'
  end;
  update public.secure_documents set
    status = target_status,
    storage_path = case when succeeded
      then complete_secure_document_v2.storage_path end,
    checksum_sha256 = case when succeeded
      then complete_secure_document_v2.checksum_sha256 end,
    content_length = case when succeeded
      then complete_secure_document_v2.content_length end,
    expires_at = case when succeeded
      then clock_timestamp() + interval '7 days' end,
    completed_at = case when target_status in ('ready', 'failed')
      then clock_timestamp() end,
    failure_reason = case when succeeded then null
      else left(coalesce(
        complete_secure_document_v2.failure_reason,
        'Fallo del generador.'
      ), 1000) end,
    worker_id = null, locked_until = null
  where id = selected.id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    selected.organization_id, null, 'secure_document', selected.id,
    case when succeeded then 'generated'
      when target_status = 'pending' then 'generation_retry_scheduled'
      else 'generation_failed' end,
    jsonb_build_object(
      'checksum', complete_secure_document_v2.checksum_sha256,
      'contentLength', complete_secure_document_v2.content_length,
      'attempt', selected.processing_attempts
    )
  );
  return target_status;
end;
$$;
revoke all on function public.complete_secure_document_v2(
  uuid, text, bigint, boolean, boolean, text, text, bigint, text
) from public, anon, authenticated;
grant execute on function public.complete_secure_document_v2(
  uuid, text, bigint, boolean, boolean, text, text, bigint, text
) to service_role;

create or replace function public.claim_expired_secure_documents(
  batch_size integer default 50
)
returns table (document_id uuid, storage_path text)
language sql
security definer
set search_path = public
as $$
  with candidates as (
    select document.id from public.secure_documents document
    where document.status = 'ready'
      and document.expires_at <= clock_timestamp()
    order by document.expires_at
    for update skip locked
    limit greatest(1, least(batch_size, 200))
  )
  update public.secure_documents document
  set status = 'expiring'
  from candidates where document.id = candidates.id
  returning document.id, document.storage_path;
$$;
revoke all on function public.claim_expired_secure_documents(integer)
  from public, anon, authenticated;
grant execute on function public.claim_expired_secure_documents(integer)
  to service_role;

create or replace function public.complete_secure_document_expiry(
  requested_document_id uuid,
  succeeded boolean,
  failure_reason text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  selected public.secure_documents%rowtype;
begin
  select * into selected from public.secure_documents document
  where document.id = requested_document_id and document.status = 'expiring'
  for update;
  if not found then return false; end if;
  update public.secure_documents set
    status = case when succeeded then 'expired' else 'ready' end,
    storage_path = case when succeeded then null else storage_path end,
    failure_reason = case when succeeded then null
      else left(coalesce(
        complete_secure_document_expiry.failure_reason,
        'Fallo al eliminar el objeto.'
      ), 1000)
      end
  where id = selected.id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    selected.organization_id, null, 'secure_document', selected.id,
    case when succeeded then 'storage_expired' else 'storage_expiry_failed' end,
    '{}'::jsonb
  );
  return true;
end;
$$;
revoke all on function public.complete_secure_document_expiry(
  uuid, boolean, text
) from public, anon, authenticated;
grant execute on function public.complete_secure_document_expiry(
  uuid, boolean, text
) to service_role;

create or replace function public.claim_expired_secure_documents_v2(
  requested_worker_id text,
  batch_size integer default 50
)
returns table (
  document_id uuid,
  storage_path text,
  lease_generation bigint
)
language sql
security definer
set search_path = public
as $$
  with candidates as (
    select document.id from public.secure_documents document
    where (
      document.status = 'ready'
      and document.expires_at <= clock_timestamp()
    ) or (
      document.status = 'expiring'
      and document.locked_until < clock_timestamp()
    )
    order by document.expires_at
    for update skip locked
    limit greatest(1, least(batch_size, 200))
  )
  update public.secure_documents document
  set status = 'expiring',
      worker_id = requested_worker_id,
      locked_until = clock_timestamp() + interval '5 minutes',
      lease_generation = document.lease_generation + 1
  from candidates where document.id = candidates.id
  returning document.id, document.storage_path, document.lease_generation;
$$;
revoke all on function public.claim_expired_secure_documents(integer)
  from service_role;
revoke all on function public.complete_secure_document_expiry(
  uuid, boolean, text
) from service_role;
revoke all on function public.claim_expired_secure_documents_v2(text, integer)
  from public, anon, authenticated;
grant execute on function public.claim_expired_secure_documents_v2(text, integer)
  to service_role;

create or replace function public.complete_secure_document_expiry_v2(
  requested_document_id uuid,
  requested_worker_id text,
  requested_lease_generation bigint,
  succeeded boolean,
  failure_reason text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  selected public.secure_documents%rowtype;
begin
  select * into selected from public.secure_documents document
  where document.id = requested_document_id
    and document.status = 'expiring'
    and document.worker_id = requested_worker_id
    and document.lease_generation = requested_lease_generation
    and document.locked_until >= clock_timestamp()
  for update;
  if not found then return false; end if;
  update public.secure_documents set
    status = case when succeeded then 'expired' else 'ready' end,
    storage_path = case when succeeded then null else storage_path end,
    failure_reason = case when succeeded then null
      else left(coalesce(
        complete_secure_document_expiry_v2.failure_reason,
        'Fallo al eliminar el objeto.'
      ), 1000)
      end,
    worker_id = null,
    locked_until = null
  where id = selected.id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    selected.organization_id, null, 'secure_document', selected.id,
    case when succeeded then 'storage_expired' else 'storage_expiry_failed' end,
    jsonb_build_object('leaseGeneration', requested_lease_generation)
  );
  return true;
end;
$$;
revoke all on function public.complete_secure_document_expiry_v2(
  uuid, text, bigint, boolean, text
) from public, anon, authenticated;
grant execute on function public.complete_secure_document_expiry_v2(
  uuid, text, bigint, boolean, text
) to service_role;

create or replace function private.reset_template_worker_state()
returns trigger language plpgsql set search_path = public, private as $$
begin
  if new.status = 'draft' then
    new.worker_id := null;
    new.locked_until := null;
    new.next_attempt_at := null;
    new.submission_attempts := 0;
  end if;
  return new;
end;
$$;
drop trigger if exists reset_template_worker_state
  on public.message_template_drafts;
create trigger reset_template_worker_state
before update on public.message_template_drafts
for each row execute function private.reset_template_worker_state();

create or replace function public.submit_message_template(
  requested_template_id uuid,
  idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
-- Event contract anchor:
-- 'message-template.submission-requested', 1,
declare
  current_org_id uuid := public.current_organization_id();
  selected public.message_template_drafts%rowtype;
  stored public.idempotency_keys%rowtype;
  request_hash text;
  response jsonb;
begin
  if current_org_id is null
    or public.current_member_role() not in ('owner', 'admin')
    or length(trim(coalesce(idempotency_key, ''))) not between 8 and 200 then
    raise exception using errcode = 'CCFOR',
      message = 'No se puede enviar la plantilla.';
  end if;
  perform private.require_administrator_aal2();
  request_hash := encode(digest(requested_template_id::text, 'sha256'), 'hex');
  insert into public.idempotency_keys (
    organization_id, key, operation, request_hash, locked_at
  ) values (
    current_org_id, idempotency_key, 'submit_message_template',
    request_hash, clock_timestamp()
  ) on conflict on constraint idempotency_keys_organization_key_unique
    do nothing;
  select * into stored from public.idempotency_keys keys
  where keys.organization_id = current_org_id and keys.key = idempotency_key
  for update;
  if stored.operation <> 'submit_message_template'
    or stored.request_hash <> request_hash then
    raise exception using errcode = 'CCIDM',
      message = 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored.completed_at is not null then return stored.response_body; end if;
  update public.message_template_drafts set
    status = 'pending_provider', submission_key = idempotency_key,
    submitted_at = clock_timestamp(), failure_reason = null,
    provider_external_id = null, submission_attempts = 0,
    worker_id = null, locked_until = null, next_attempt_at = null,
    updated_at = clock_timestamp()
  where id = requested_template_id and organization_id = current_org_id
    and status in (
      'draft', 'rejected', 'provider_rejected', 'dead_letter'
    )
  returning * into selected;
  if not found then
    raise exception using errcode = 'CCNFD',
      message = 'El borrador no existe o ya fue enviado.';
  end if;
  insert into public.outbox_events (
    organization_id, aggregate_type, aggregate_id, event_type,
    event_version, payload
  ) values (
    current_org_id, 'message_template', selected.id,
    'message-template.submission-requested', 1,
    jsonb_build_object(
      'templateId', selected.id, 'name', selected.name,
      'language', selected.language, 'category', selected.category
    )
  );
  response := jsonb_build_object(
    'templateId', selected.id, 'status', selected.status, 'duplicate', false
  );
  update public.idempotency_keys set response_status = 202,
    response_body = response, completed_at = clock_timestamp(), locked_at = null
  where organization_id = current_org_id and key = idempotency_key;
  return response;
end;
$$;

create or replace function public.claim_message_template_submissions_v2(
  requested_worker_id text,
  batch_size integer default 10
)
returns table (
  template_id uuid, organization_id uuid, name text, language text,
  category text, body text, variables text[], lease_generation bigint,
  submission_attempts integer
)
language sql
security definer
set search_path = public
as $$
  with candidates as (
    select draft.id
    from public.message_template_drafts draft
    where (
      draft.status = 'pending_provider'
      or (
        draft.status = 'retry_scheduled'
        and draft.next_attempt_at <= clock_timestamp()
      )
      or (
        draft.status = 'processing_provider'
        and draft.locked_until < clock_timestamp()
      )
    )
      and draft.provider_external_id is null
      and draft.submission_attempts < 5
    order by coalesce(draft.next_attempt_at, draft.submitted_at)
    for update skip locked
    limit greatest(1, least(batch_size, 25))
  )
  update public.message_template_drafts draft
  set status = 'processing_provider',
      worker_id = requested_worker_id,
      locked_until = clock_timestamp() + interval '5 minutes',
      lease_generation = draft.lease_generation + 1,
      submission_attempts = draft.submission_attempts + 1,
      updated_at = clock_timestamp()
  from candidates where draft.id = candidates.id
  returning draft.id, draft.organization_id, draft.name, draft.language,
    draft.category, draft.body, draft.variables, draft.lease_generation,
    draft.submission_attempts;
$$;
revoke all on function public.claim_message_template_submissions(integer)
  from service_role;
revoke all on function public.complete_message_template_submission(
  uuid, text, text, text
) from service_role;
revoke all on function public.claim_message_template_submissions_v2(
  text, integer
) from public, anon, authenticated;
grant execute on function public.claim_message_template_submissions_v2(
  text, integer
) to service_role;

create or replace function public.complete_message_template_submission_v2(
  requested_template_id uuid,
  requested_worker_id text,
  requested_lease_generation bigint,
  provider_status text,
  provider_external_id text default null,
  failure_reason text default null,
  retry_at timestamptz default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if provider_status not in (
    'pending_provider', 'approved', 'provider_rejected',
    'retry_scheduled', 'dead_letter'
  ) or (
    provider_status = 'retry_scheduled'
    and (retry_at is null or retry_at <= clock_timestamp())
  ) or length(coalesce(provider_external_id, '')) > 500 then
    raise exception 'El estado del proveedor no es válido.';
  end if;
  update public.message_template_drafts set
    status = provider_status,
    provider_external_id = coalesce(
      complete_message_template_submission_v2.provider_external_id,
      message_template_drafts.provider_external_id
    ),
    failure_reason = case
      when provider_status in ('approved', 'pending_provider') then null
      else left(coalesce(
        complete_message_template_submission_v2.failure_reason,
        'Fallo del proveedor.'
      ), 1000) end,
    next_attempt_at = case when provider_status = 'retry_scheduled'
      then retry_at end,
    worker_id = null, locked_until = null, updated_at = clock_timestamp()
  where id = requested_template_id and status = 'processing_provider'
    and worker_id = requested_worker_id
    and lease_generation = requested_lease_generation
    and locked_until >= clock_timestamp();
  return found;
end;
$$;
revoke all on function public.complete_message_template_submission_v2(
  uuid, text, bigint, text, text, text, timestamptz
) from public, anon, authenticated;
grant execute on function public.complete_message_template_submission_v2(
  uuid, text, bigint, text, text, text, timestamptz
) to service_role;

create or replace function public.complete_message_template_review(
  requested_template_id uuid,
  requested_provider_external_id text,
  provider_status text,
  failure_reason text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if provider_status not in ('approved', 'provider_rejected')
    or length(trim(coalesce(requested_provider_external_id, '')))
      not between 1 and 500 then
    raise exception 'La revisión del proveedor no es válida.';
  end if;
  update public.message_template_drafts set
    status = provider_status,
    failure_reason = case when provider_status = 'provider_rejected'
      then left(coalesce(
        complete_message_template_review.failure_reason,
        'Rechazada por el proveedor.'
      ), 1000)
      else null end,
    updated_at = clock_timestamp()
  where id = requested_template_id and status = 'pending_provider'
    and provider_external_id = requested_provider_external_id;
  return found;
end;
$$;
revoke all on function public.complete_message_template_review(
  uuid, text, text, text
) from public, anon, authenticated;
grant execute on function public.complete_message_template_review(
  uuid, text, text, text
) to service_role;

create or replace function public.claim_portfolio_import_jobs_v2(
  requested_worker_id text,
  batch_size integer default 5
)
returns table (
  job_id uuid, organization_id uuid, lease_generation bigint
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
        and job.consecutive_failures < 5
      )
    order by job.created_at
    for update skip locked
    limit greatest(1, least(batch_size, 20))
  )
  update public.portfolio_import_jobs job
  set status = 'processing',
      consecutive_failures = case when job.status = 'processing'
        then job.consecutive_failures + 1 else job.consecutive_failures end,
      worker_id = requested_worker_id,
      locked_until = clock_timestamp() + interval '5 minutes',
      lease_generation = job.lease_generation + 1,
      attempts = job.attempts + 1,
      updated_at = clock_timestamp()
  from candidates where job.id = candidates.id
  returning job.id, job.organization_id, job.lease_generation;
$$;
revoke all on function public.claim_portfolio_import_jobs(text, integer)
  from service_role;
revoke all on function public.process_portfolio_import_chunk(
  uuid, text, integer
) from service_role;
revoke all on function public.claim_portfolio_import_jobs_v2(text, integer)
  from public, anon, authenticated;
grant execute on function public.claim_portfolio_import_jobs_v2(text, integer)
  to service_role;

create or replace function public.process_portfolio_import_chunk_v2(
  requested_job_id uuid,
  requested_worker_id text,
  requested_lease_generation bigint,
  chunk_size integer default 500
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not exists (
    select 1 from public.portfolio_import_jobs job
    where job.id = requested_job_id and job.status = 'processing'
      and job.worker_id = requested_worker_id
      and job.lease_generation = requested_lease_generation
      and job.locked_until >= clock_timestamp()
    for update
  ) then
    return jsonb_build_object('accepted', false, 'status', 'lease_lost');
  end if;
  result := public.process_portfolio_import_chunk(
    requested_job_id, requested_worker_id, chunk_size
  );
  if coalesce((result->>'accepted')::boolean, false) then
    update public.portfolio_import_jobs
    set consecutive_failures = 0
    where id = requested_job_id;
  end if;
  return result;
end;
$$;
revoke all on function public.process_portfolio_import_chunk_v2(
  uuid, text, bigint, integer
) from public, anon, authenticated;
grant execute on function public.process_portfolio_import_chunk_v2(
  uuid, text, bigint, integer
) to service_role;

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
    or length(trim(coalesce(notification_key, ''))) not between 3 and 200
    or (
      notification_action = 'snooze'
      and (
        snoozed_until is null
        or snoozed_until <= clock_timestamp()
        or snoozed_until > clock_timestamp() + interval '90 days'
      )
    ) or not exists (
      select 1
      from jsonb_array_elements(
        public.commercial_workspace()->'notifications'
      ) notification
      where notification->>'id' = notification_key
    ) then
    raise exception using errcode = 'CCVAL',
      message = 'La acción de notificación no es válida.';
  end if;
  insert into public.workspace_notification_states (
    organization_id, user_id, notification_key,
    read_at, dismissed_at, snoozed_until
  ) values (
    current_org_id, current_actor_id, notification_key,
    case when notification_action in ('read', 'dismiss')
      then clock_timestamp() end,
    case when notification_action = 'dismiss' then clock_timestamp() end,
    case when notification_action = 'snooze' then snoozed_until end
  )
  on conflict on constraint workspace_notification_states_pkey do update set
    read_at = case
      when notification_action = 'restore' then null
      when notification_action in ('read', 'dismiss') then clock_timestamp()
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

create or replace function public.commercial_worker_health()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
begin
  if current_org_id is null
    or public.current_member_role() not in ('owner', 'admin') then
    raise exception using errcode = 'CCFOR',
      message = 'Solo administradores pueden consultar la salud operativa.';
  end if;
  return jsonb_build_object(
    'generatedAt', now(),
    'importsQueued', (
      select count(*) from public.portfolio_import_jobs job
      where job.organization_id = current_org_id and job.status = 'queued'
    ),
    'importsFailed', (
      select count(*) from public.portfolio_import_jobs job
      where job.organization_id = current_org_id
        and (
          job.status = 'failed'
          or job.consecutive_failures >= 5
        )
    ),
    'oldestImportAgeSeconds', coalesce((
      select extract(epoch from now() - min(job.created_at))::bigint
      from public.portfolio_import_jobs job
      where job.organization_id = current_org_id
        and job.status in ('queued', 'processing')
    ), 0),
    'documentsPending', (
      select count(*) from public.secure_documents document
      where document.organization_id = current_org_id
        and document.status in ('pending', 'processing', 'expiring')
    ),
    'documentsExhausted', (
      select count(*) from public.secure_documents document
      where document.organization_id = current_org_id
        and document.status = 'processing'
        and document.processing_attempts >= 5
    ),
    'oldestDocumentAgeSeconds', coalesce((
      select extract(epoch from now() - min(document.created_at))::bigint
      from public.secure_documents document
      where document.organization_id = current_org_id
        and document.status in ('pending', 'processing', 'expiring')
    ), 0),
    'templatesPending', (
      select count(*) from public.message_template_drafts draft
      where draft.organization_id = current_org_id
        and draft.status in (
          'pending_provider', 'processing_provider', 'retry_scheduled'
        )
    ),
    'templatesExhausted', (
      select count(*) from public.message_template_drafts draft
      where draft.organization_id = current_org_id
        and draft.status = 'dead_letter'
    ),
    'oldestTemplateAgeSeconds', coalesce((
      select extract(epoch from now() - min(draft.submitted_at))::bigint
      from public.message_template_drafts draft
      where draft.organization_id = current_org_id
        and draft.status in (
          'pending_provider', 'processing_provider', 'retry_scheduled'
        )
    ), 0)
  );
end;
$$;

create or replace function public.commercial_workspace_v2()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  base jsonb := public.commercial_workspace();
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  member_role public.member_role := public.current_member_role();
  visible_notifications jsonb;
  orders jsonb;
  documents jsonb;
  import_jobs jsonb;
begin
  select coalesce(jsonb_agg(
    notification || jsonb_build_object('readAt', state.read_at)
    order by (notification->>'createdAt') desc
  ), '[]'::jsonb)
  into visible_notifications
  from jsonb_array_elements(base->'notifications') notification
  left join public.workspace_notification_states state
    on state.organization_id = current_org_id
    and state.user_id = current_actor_id
    and state.notification_key = notification->>'id'
  where state.dismissed_at is null
    and (state.snoozed_until is null or state.snoozed_until <= clock_timestamp());
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', selected.id, 'clientId', selected.client_id,
    'salespersonId', selected.salesperson_id, 'number', selected.number,
    'amount', selected.amount, 'currency', selected.currency,
    'status', selected.status, 'rationale', selected.rationale,
    'reviewedBy', selected.reviewed_by, 'reviewedAt', selected.reviewed_at,
    'invoiceId', selected.invoice_id, 'createdAt', selected.created_at
  ) order by selected.created_at desc), '[]'::jsonb)
  into orders
  from (
    select * from public.sales_orders
    where organization_id = current_org_id
      and (
        member_role in ('owner', 'admin', 'collector')
        or salesperson_id = current_actor_id
      )
    order by created_at desc limit 200
  ) selected;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', selected.id, 'clientId', selected.client_id,
    'invoiceId', selected.invoice_id, 'kind', selected.kind,
    'fileName', selected.file_name, 'status', selected.status,
    'checksumSha256', selected.checksum_sha256,
    'failureReason', selected.failure_reason,
    'expiresAt', selected.expires_at, 'createdAt', selected.created_at
  ) order by selected.created_at desc), '[]'::jsonb)
  into documents
  from (
    select document.* from public.secure_documents document
    where document.organization_id = current_org_id
      and (
        member_role in ('owner', 'admin', 'collector')
        or exists (
          select 1 from public.clients client
          where client.id = document.client_id
            and client.salesperson_id = current_actor_id
        )
      )
      and (
        document.kind <> 'privacy_export'
        or member_role in ('owner', 'admin')
      )
    order by document.created_at desc limit 100
  ) selected;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', selected.id, 'fileName', selected.file_name,
    'status', selected.status, 'totalRows', selected.total_rows,
    'processedRows', selected.processed_rows,
    'importedRows', selected.imported_rows,
    'skippedRows', selected.skipped_rows,
    'failedRows', selected.failed_rows, 'lastError', selected.last_error,
    'createdAt', selected.created_at
  ) order by selected.created_at desc), '[]'::jsonb)
  into import_jobs
  from (
    select * from public.portfolio_import_jobs
    where organization_id = current_org_id
      and member_role in ('owner', 'admin', 'collector')
    order by created_at desc limit 50
  ) selected;
  base := jsonb_set(base, '{notifications}', visible_notifications);
  base := jsonb_set(base, '{orders}', orders);
  base := jsonb_set(base, '{documents}', documents);
  base := jsonb_set(base, '{importJobs}', import_jobs);
  if member_role not in ('owner', 'admin') then
    base := jsonb_set(base, '{audit}', '[]'::jsonb);
    base := jsonb_set(base, '{templateDrafts}', '[]'::jsonb);
  end if;
  base := jsonb_set(base, '{templateDrafts}', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', draft.id, 'name', draft.name, 'language', draft.language,
      'category', draft.category, 'body', draft.body,
      'variables', draft.variables, 'status', draft.status,
      'failureReason', draft.failure_reason, 'updatedAt', draft.updated_at
    ) order by draft.updated_at desc)
    from (
      select * from public.message_template_drafts
      where organization_id = current_org_id
        and member_role in ('owner', 'admin')
      order by updated_at desc limit 100
    ) draft
  ), '[]'::jsonb));
  return base;
end;
$$;
