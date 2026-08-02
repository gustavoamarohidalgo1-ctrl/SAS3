-- migration-mode: expand

alter table public.secure_documents
  add column if not exists processing_attempts integer not null default 0
    check (processing_attempts between 0 and 20),
  add column if not exists processing_started_at timestamptz;

alter table public.message_template_drafts
  add column if not exists submission_attempts integer not null default 0
    check (submission_attempts between 0 and 20);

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
    where (
      document.status = 'pending'
      or (
        document.status = 'processing'
        and document.processing_started_at <
          clock_timestamp() - interval '10 minutes'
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
        processing_attempts = document.processing_attempts + 1,
        processing_started_at = clock_timestamp()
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
    where (
      draft.status = 'pending_provider'
      or (
        draft.status = 'processing_provider'
        and draft.updated_at < clock_timestamp() - interval '10 minutes'
      )
    )
      and draft.provider_external_id is null
      and draft.submission_attempts < 5
    order by draft.submitted_at
    for update skip locked
    limit greatest(1, least(batch_size, 25))
  )
  update public.message_template_drafts draft
  set status = 'processing_provider',
      submission_attempts = draft.submission_attempts + 1,
      updated_at = clock_timestamp()
  from candidates
  where draft.id = candidates.id
  returning draft.id, draft.organization_id, draft.name, draft.language,
    draft.category, draft.body, draft.variables;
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
      where job.organization_id = current_org_id and job.status = 'failed'
    ),
    'documentsPending', (
      select count(*) from public.secure_documents document
      where document.organization_id = current_org_id
        and document.status in ('pending', 'processing')
    ),
    'documentsExhausted', (
      select count(*) from public.secure_documents document
      where document.organization_id = current_org_id
        and document.status = 'processing'
        and document.processing_attempts >= 5
    ),
    'templatesPending', (
      select count(*) from public.message_template_drafts draft
      where draft.organization_id = current_org_id
        and draft.status in ('pending_provider', 'processing_provider')
    ),
    'templatesExhausted', (
      select count(*) from public.message_template_drafts draft
      where draft.organization_id = current_org_id
        and draft.status in ('pending_provider', 'processing_provider')
        and draft.submission_attempts >= 5
    )
  );
end;
$$;
revoke all on function public.commercial_worker_health() from public, anon;
grant execute on function public.commercial_worker_health() to authenticated;
