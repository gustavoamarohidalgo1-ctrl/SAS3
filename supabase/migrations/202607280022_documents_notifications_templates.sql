-- migration-mode: expand

alter table public.secure_documents
  drop constraint if exists secure_documents_status_check;
alter table public.secure_documents
  add constraint secure_documents_status_check check (
    status in ('pending', 'processing', 'ready', 'failed', 'expired')
  );

alter table public.message_template_drafts
  add column if not exists provider_external_id text,
  add column if not exists submission_key text,
  add column if not exists failure_reason text,
  add column if not exists submitted_at timestamptz;
alter table public.message_template_drafts
  drop constraint if exists message_template_drafts_status_check;
alter table public.message_template_drafts
  add constraint message_template_drafts_status_check check (
    status in (
      'draft', 'pending_provider', 'processing_provider',
      'approved', 'rejected'
    )
  );
create unique index if not exists message_template_submission_key_unique
  on public.message_template_drafts (organization_id, submission_key)
  where submission_key is not null;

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
  stored public.idempotency_keys%rowtype;
  request_hash text;
  response jsonb;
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
  request_hash := encode(digest(concat_ws(
    '|', requested_client_id, requested_invoice_id, document_kind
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
    request_key, created_by
  ) values (
    current_org_id, requested_client_id, requested_invoice_id, document_kind,
    document_kind || '-' || to_char(clock_timestamp(), 'YYYYMMDD-HH24MISS')
      || '-' || left(idempotency_key, 8) || '.pdf',
    idempotency_key, current_actor_id
  ) returning * into document;
  response := jsonb_build_object(
    'documentId', document.id, 'status', document.status, 'duplicate', false
  );
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'secure_document', document.id,
    'secure_document_requested',
    jsonb_build_object('kind', document_kind, 'invoiceId', requested_invoice_id)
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
  update public.idempotency_keys set
    response_status = 202, response_body = response,
    completed_at = clock_timestamp(), locked_at = null
  where organization_id = current_org_id and key = idempotency_key;
  return response;
end;
$$;

create or replace function public.claim_secure_documents(
  worker_id text,
  batch_size integer default 10
)
returns table (
  document_id uuid,
  organization_id uuid,
  client_id uuid,
  invoice_id uuid,
  kind text,
  file_name text,
  payload jsonb
)
language sql
security definer
set search_path = public
as $$
  with candidates as (
    select document.id
    from public.secure_documents document
    where document.status = 'pending'
    order by document.created_at
    for update skip locked
    limit greatest(1, least(batch_size, 25))
  ),
  claimed as (
    update public.secure_documents document
    set status = 'processing'
    from candidates
    where document.id = candidates.id
    returning document.*
  )
  select
    document.id, document.organization_id, document.client_id,
    document.invoice_id, document.kind, document.file_name,
    jsonb_build_object(
      'clientName', client.legal_name,
      'clientTaxId', client.tax_id,
      'invoiceNumber', invoice.number,
      'issuedAt', invoice.issued_at,
      'dueAt', invoice.due_at,
      'amount', invoice.original_amount,
      'currency', coalesce(invoice.currency, client.credit_currency)
    )
  from claimed document
  join public.clients client on client.id = document.client_id
    and client.organization_id = document.organization_id
  left join public.invoices invoice on invoice.id = document.invoice_id
    and invoice.organization_id = document.organization_id;
$$;
revoke all on function public.claim_secure_documents(text, integer)
  from public, anon, authenticated;
grant execute on function public.claim_secure_documents(text, integer)
  to service_role;

create or replace function public.complete_secure_document(
  requested_document_id uuid,
  succeeded boolean,
  storage_path text default null,
  checksum_sha256 text default null,
  content_length bigint default null,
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
    and document.status = 'processing'
  for update;
  if not found then return false; end if;
  if succeeded and (
    length(trim(coalesce(storage_path, ''))) < 3
    or checksum_sha256 !~ '^[0-9a-f]{64}$'
    or content_length <= 0
  ) then
    raise exception 'El documento generado no tiene evidencia válida.';
  end if;
  update public.secure_documents set
    status = case when succeeded then 'ready' else 'failed' end,
    storage_path = case when succeeded then storage_path end,
    checksum_sha256 = case when succeeded then checksum_sha256 end,
    content_length = case when succeeded then content_length end,
    expires_at = case when succeeded
      then clock_timestamp() + interval '7 days' end,
    completed_at = clock_timestamp(),
    failure_reason = case when succeeded
      then null else left(coalesce(failure_reason, 'Fallo del generador.'), 1000)
      end
  where id = selected.id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    selected.organization_id, null, 'secure_document', selected.id,
    case when succeeded then 'generated' else 'generation_failed' end,
    jsonb_build_object(
      'checksum', checksum_sha256, 'contentLength', content_length
    )
  );
  return true;
end;
$$;
revoke all on function public.complete_secure_document(
  uuid, boolean, text, text, bigint, text
) from public, anon, authenticated;
grant execute on function public.complete_secure_document(
  uuid, boolean, text, text, bigint, text
) to service_role;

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
  selected public.secure_documents%rowtype;
begin
  select * into selected from public.secure_documents document
  where document.id = requested_document_id
    and document.organization_id = current_org_id
    and document.status = 'ready'
    and document.expires_at > clock_timestamp()
  for update;
  if not found then
    raise exception using errcode = 'CCNFD',
      message = 'El documento no existe o ya expiró.';
  end if;
  update public.secure_documents set download_count = download_count + 1
  where id = selected.id;
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'secure_document', selected.id,
    'download_authorized', jsonb_build_object('checksum', selected.checksum_sha256)
  );
  return jsonb_build_object(
    'storagePath', selected.storage_path,
    'fileName', selected.file_name,
    'checksumSha256', selected.checksum_sha256,
    'expiresAt', selected.expires_at
  );
end;
$$;
revoke all on function public.authorize_secure_document_download(uuid)
  from public, anon;
grant execute on function public.authorize_secure_document_download(uuid)
  to authenticated;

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
  stored public.idempotency_keys%rowtype;
  request_hash text;
  response jsonb;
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
  request_hash := encode(digest(concat_ws(
    '|', template_name, template_language, template_category, template_body
  ), 'sha256'), 'hex');
  insert into public.idempotency_keys (
    organization_id, key, operation, request_hash, locked_at
  ) values (
    current_org_id, idempotency_key, 'save_message_template_draft',
    request_hash, clock_timestamp()
  ) on conflict on constraint idempotency_keys_organization_key_unique
    do nothing;
  select * into stored from public.idempotency_keys keys
  where keys.organization_id = current_org_id and keys.key = idempotency_key
  for update;
  if stored.operation <> 'save_message_template_draft'
    or stored.request_hash <> request_hash then
    raise exception using errcode = 'CCIDM',
      message = 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if stored.completed_at is not null then return stored.response_body; end if;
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
    failure_reason = null, provider_external_id = null,
    updated_at = clock_timestamp()
  returning * into draft;
  response := jsonb_build_object(
    'templateId', draft.id, 'status', draft.status, 'duplicate', false
  );
  insert into public.audit_events (
    organization_id, actor_id, entity_type, entity_id, action, metadata
  ) values (
    current_org_id, current_actor_id, 'message_template', draft.id,
    'draft_saved', jsonb_build_object(
      'name', draft.name, 'language', draft.language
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
  update public.idempotency_keys set
    response_status = 200, response_body = response,
    completed_at = clock_timestamp(), locked_at = null
  where organization_id = current_org_id and key = idempotency_key;
  return response;
end;
$$;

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
begin
  if current_org_id is null
    or public.current_member_role() not in ('owner', 'admin')
    or length(trim(coalesce(idempotency_key, ''))) < 8 then
    raise exception using errcode = 'CCFOR',
      message = 'No se puede enviar la plantilla.';
  end if;
  perform private.require_administrator_aal2();
  update public.message_template_drafts set
    status = 'pending_provider', submission_key = idempotency_key,
    submitted_at = clock_timestamp(), failure_reason = null,
    updated_at = clock_timestamp()
  where id = requested_template_id and organization_id = current_org_id
    and status in ('draft', 'rejected')
  returning * into selected;
  if not found then
    select * into selected from public.message_template_drafts
    where organization_id = current_org_id
      and submission_key = idempotency_key;
    if not found then
      raise exception using errcode = 'CCNFD',
        message = 'El borrador no existe o ya fue enviado.';
    end if;
    return jsonb_build_object(
      'templateId', selected.id, 'status', selected.status, 'duplicate', true
    );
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
  return jsonb_build_object(
    'templateId', selected.id, 'status', selected.status, 'duplicate', false
  );
end;
$$;
revoke all on function public.submit_message_template(uuid, text)
  from public, anon;
grant execute on function public.submit_message_template(uuid, text)
  to authenticated;

create or replace function public.claim_message_template_submissions(
  batch_size integer default 10
)
returns table (
  template_id uuid,
  organization_id uuid,
  name text,
  language text,
  category text,
  body text,
  variables text[]
)
language sql
security definer
set search_path = public
as $$
  with candidates as (
    select draft.id
    from public.message_template_drafts draft
    where draft.status = 'pending_provider'
      and draft.provider_external_id is null
    order by draft.submitted_at
    for update skip locked
    limit greatest(1, least(batch_size, 25))
  )
  update public.message_template_drafts draft
  set status = 'processing_provider', updated_at = clock_timestamp()
  from candidates
  where draft.id = candidates.id
  returning draft.id, draft.organization_id, draft.name, draft.language,
    draft.category, draft.body, draft.variables;
$$;
revoke all on function public.claim_message_template_submissions(integer)
  from public, anon, authenticated;
grant execute on function public.claim_message_template_submissions(integer)
  to service_role;

create or replace function public.complete_message_template_submission(
  requested_template_id uuid,
  provider_status text,
  provider_external_id text default null,
  failure_reason text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if provider_status not in ('pending_provider', 'approved', 'rejected') then
    raise exception 'El estado del proveedor no es válido.';
  end if;
  update public.message_template_drafts set
    status = provider_status,
    provider_external_id = coalesce(
      complete_message_template_submission.provider_external_id,
      message_template_drafts.provider_external_id
    ),
    failure_reason = case when provider_status <> 'rejected' then null
      else left(coalesce(failure_reason, 'Rechazada por el proveedor.'), 1000)
      end,
    updated_at = clock_timestamp()
  where id = requested_template_id
    and status in ('processing_provider', 'pending_provider');
  return found;
end;
$$;
revoke all on function public.complete_message_template_submission(
  uuid, text, text, text
) from public, anon, authenticated;
grant execute on function public.complete_message_template_submission(
  uuid, text, text, text
) to service_role;

create or replace function public.pending_message_template_reviews(
  result_limit integer default 25
)
returns table (
  template_id uuid,
  organization_id uuid,
  provider_external_id text
)
language sql
security definer
set search_path = public
as $$
  select draft.id, draft.organization_id, draft.provider_external_id
  from public.message_template_drafts draft
  where draft.status = 'pending_provider'
    and draft.provider_external_id is not null
  order by draft.updated_at
  limit greatest(1, least(result_limit, 100));
$$;
revoke all on function public.pending_message_template_reviews(integer)
  from public, anon, authenticated;
grant execute on function public.pending_message_template_reviews(integer)
  to service_role;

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
    order by created_at desc limit 200
  ) selected;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', selected.id, 'clientId', selected.client_id,
    'invoiceId', selected.invoice_id, 'kind', selected.kind,
    'fileName', selected.file_name, 'status', selected.status,
    'checksumSha256', selected.checksum_sha256,
    'expiresAt', selected.expires_at, 'createdAt', selected.created_at
  ) order by selected.created_at desc), '[]'::jsonb)
  into documents
  from (
    select * from public.secure_documents
    where organization_id = current_org_id
    order by created_at desc limit 100
  ) selected;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', selected.id, 'fileName', selected.file_name,
    'status', selected.status, 'totalRows', selected.total_rows,
    'processedRows', selected.processed_rows,
    'importedRows', selected.imported_rows,
    'skippedRows', selected.skipped_rows,
    'failedRows', selected.failed_rows, 'createdAt', selected.created_at
  ) order by selected.created_at desc), '[]'::jsonb)
  into import_jobs
  from (
    select * from public.portfolio_import_jobs
    where organization_id = current_org_id
    order by created_at desc limit 50
  ) selected;
  return jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(base, '{notifications}', visible_notifications),
        '{orders}', orders
      ),
      '{documents}', documents
    ),
    '{importJobs}', import_jobs
  );
end;
$$;
revoke all on function public.commercial_workspace_v2() from public, anon;
grant execute on function public.commercial_workspace_v2() to authenticated;

create or replace function public.workspace_client_window_v2(
  required_client_ids uuid[] default '{}'::uuid[],
  required_tax_ids text[] default '{}'::text[],
  base_limit integer default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  base jsonb := public.workspace_client_window(
    required_client_ids, required_tax_ids, base_limit
  );
  current_org_id uuid := public.current_organization_id();
  items jsonb;
begin
  select coalesce(jsonb_agg(
    item || jsonb_build_object(
      'salespersonId', client.salesperson_id,
      'salespersonName', profile.full_name
    )
    order by lower(item->>'name'), item->>'id'
  ), '[]'::jsonb)
  into items
  from jsonb_array_elements(base->'items') item
  join public.clients client on client.id = (item->>'id')::uuid
    and client.organization_id = current_org_id
  left join public.profiles profile on profile.id = client.salesperson_id
    and profile.organization_id = current_org_id;
  return jsonb_set(base, '{items}', items);
end;
$$;
revoke all on function public.workspace_client_window_v2(
  uuid[], text[], integer
) from public, anon;
grant execute on function public.workspace_client_window_v2(
  uuid[], text[], integer
) to authenticated;
