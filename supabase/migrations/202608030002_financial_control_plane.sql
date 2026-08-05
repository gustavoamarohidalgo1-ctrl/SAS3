-- migration-mode: expand
-- description: Aprobaciones financieras, publicación gobernada, frontera de pagos, salud y cadena de auditoría.

alter table public.organizations
  add column if not exists financial_approval_threshold numeric(18, 4)
    check (financial_approval_threshold is null or financial_approval_threshold > 0),
  add column if not exists enforce_rule_approval boolean not null default false;

create table public.financial_approval_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  operation text not null check (operation in (
    'bulk_payment', 'payment_reversal', 'credit_limit', 'portfolio_export'
  )),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  amount numeric(18, 4) not null check (amount > 0),
  currency text not null,
  rationale text not null check (length(trim(rationale)) between 10 and 1000),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'consumed', 'expired')),
  idempotency_key text not null,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  decided_by uuid references public.profiles(id) on delete restrict,
  decision_note text,
  decided_at timestamptz,
  consumed_at timestamptz,
  expires_at timestamptz not null default (clock_timestamp() + interval '24 hours'),
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id, idempotency_key)
);
create index financial_approval_queue_idx
  on public.financial_approval_requests (organization_id, status, expires_at);
alter table public.financial_approval_requests enable row level security;
create policy "financial_approvals_select_organization"
  on public.financial_approval_requests for select to authenticated
  using (organization_id = public.current_organization_id());
revoke insert, update, delete on public.financial_approval_requests
from authenticated, anon;
grant select on public.financial_approval_requests to authenticated;

create or replace function public.request_financial_approval(
  requested_operation text,
  requested_payload jsonb,
  requested_amount numeric,
  requested_currency text,
  requested_rationale text,
  requested_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  payload_hash_value text;
  approval public.financial_approval_requests%rowtype;
  inserted_count integer := 0;
begin
  if current_org_id is null or current_actor_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if public.current_member_role() not in ('owner', 'admin', 'collector', 'sales') then
    raise exception 'El rol no puede solicitar aprobaciones.' using errcode = '42501';
  end if;
  if requested_operation not in (
    'bulk_payment', 'payment_reversal', 'credit_limit', 'portfolio_export'
  ) or jsonb_typeof(requested_payload) <> 'object'
     or requested_amount <= 0
     or length(trim(coalesce(requested_rationale, ''))) not between 10 and 1000
     or length(trim(coalesce(requested_idempotency_key, ''))) < 8 then
    raise exception 'La solicitud de aprobación contiene datos inválidos.';
  end if;
  payload_hash_value := encode(digest(requested_payload::text, 'sha256'), 'hex');
  insert into public.financial_approval_requests (
    organization_id, operation, payload, payload_hash, amount, currency,
    rationale, idempotency_key, requested_by
  ) values (
    current_org_id, requested_operation, requested_payload, payload_hash_value,
    requested_amount, requested_currency, trim(requested_rationale),
    requested_idempotency_key, current_actor_id
  ) on conflict (organization_id, idempotency_key) do nothing;
  get diagnostics inserted_count = row_count;
  select * into approval from public.financial_approval_requests
  where organization_id = current_org_id
    and financial_approval_requests.idempotency_key =
      requested_idempotency_key;
  if approval.payload_hash <> payload_hash_value
     or approval.operation <> requested_operation
     or approval.amount <> requested_amount
     or approval.currency <> requested_currency then
    raise exception 'La clave idempotente fue usada con otra solicitud.';
  end if;
  if inserted_count = 1 then
    insert into public.audit_events
      (organization_id, actor_id, entity_type, entity_id, action, metadata)
    values (current_org_id, current_actor_id, 'financial_approval', approval.id,
      'requested', jsonb_build_object('operation', approval.operation,
        'amount', approval.amount, 'currency', approval.currency));
  end if;
  return jsonb_build_object('approvalId', approval.id, 'status', approval.status,
    'expiresAt', approval.expires_at, 'payloadHash', approval.payload_hash);
end;
$$;

create or replace function public.decide_financial_approval(
  approval_id uuid,
  decision text,
  requested_decision_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  approval public.financial_approval_requests%rowtype;
begin
  perform private.require_administrator_aal2();
  if decision not in ('approve', 'reject')
     or length(trim(coalesce(requested_decision_note, ''))) not between 5 and 1000 then
    raise exception 'La decisión contiene datos inválidos.';
  end if;
  select * into approval from public.financial_approval_requests
  where id = approval_id and organization_id = current_org_id for update;
  if approval.id is null then raise exception 'La solicitud no existe.'; end if;
  if approval.status <> 'pending' or approval.expires_at <= clock_timestamp() then
    update public.financial_approval_requests set status = 'expired'
    where id = approval.id and status = 'pending';
    raise exception 'La solicitud ya no está pendiente.';
  end if;
  if approval.requested_by = current_actor_id then
    raise exception 'El solicitante no puede aprobar su propia operación.'
      using errcode = '42501';
  end if;
  update public.financial_approval_requests
  set status = case when decision = 'approve' then 'approved' else 'rejected' end,
      decided_by = current_actor_id, decision_note = trim(requested_decision_note),
      decided_at = clock_timestamp()
  where id = approval.id returning * into approval;
  insert into public.audit_events
    (organization_id, actor_id, entity_type, entity_id, action, metadata)
  values (current_org_id, current_actor_id, 'financial_approval', approval.id,
    approval.status, jsonb_build_object('note', approval.decision_note));
  return jsonb_build_object('approvalId', approval.id, 'status', approval.status,
    'decidedAt', approval.decided_at);
end;
$$;

create or replace function public.financial_approval_queue()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', request.id, 'operation', request.operation, 'amount', request.amount,
    'currency', request.currency, 'rationale', request.rationale,
    'status', case when request.status = 'pending' and request.expires_at <= now()
      then 'expired' else request.status end,
    'requestedBy', profile.full_name, 'expiresAt', request.expires_at,
    'createdAt', request.created_at
  ) order by request.created_at desc), '[]'::jsonb)
  from public.financial_approval_requests request
  join public.profiles profile on profile.id = request.requested_by
  where request.organization_id = public.current_organization_id()
$$;

revoke all on function public.request_financial_approval(text,jsonb,numeric,text,text,text)
from public, anon;
revoke all on function public.decide_financial_approval(uuid,text,text)
from public, anon;
revoke all on function public.financial_approval_queue() from public, anon;
grant execute on function public.request_financial_approval(text,jsonb,numeric,text,text,text),
  public.decide_financial_approval(uuid,text,text), public.financial_approval_queue()
to authenticated;

create table public.collection_rule_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  rule_id uuid not null references public.collection_rules(id) on delete cascade,
  version integer not null check (version > 0),
  configuration jsonb not null check (jsonb_typeof(configuration) = 'object'),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'published', 'rejected', 'superseded')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  reviewed_by uuid references public.profiles(id) on delete restrict,
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (rule_id, version)
);
alter table public.collection_rule_versions enable row level security;
create policy "collection_rule_versions_select_organization"
  on public.collection_rule_versions for select to authenticated
  using (organization_id = public.current_organization_id());
revoke insert, update, delete on public.collection_rule_versions
from authenticated, anon;
grant select on public.collection_rule_versions to authenticated;

create or replace function public.submit_collection_rule_version(
  requested_rule_id uuid,
  requested_configuration jsonb
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  version_number integer;
  version_id uuid;
begin
  if current_actor_id is null or current_org_id is null then
    raise exception 'La sesión no pertenece a una organización.';
  end if;
  if jsonb_typeof(requested_configuration) <> 'object'
     or not exists (select 1 from public.collection_rules
       where id = requested_rule_id and organization_id = current_org_id) then
    raise exception 'La regla o su configuración no son válidas.';
  end if;
  select coalesce(max(version), 0) + 1 into version_number
  from public.collection_rule_versions where rule_id = requested_rule_id;
  insert into public.collection_rule_versions
    (organization_id, rule_id, version, configuration, created_by)
  values (current_org_id, requested_rule_id, version_number,
    requested_configuration, current_actor_id) returning id into version_id;
  return jsonb_build_object('versionId', version_id, 'version', version_number,
    'status', 'pending_review');
end;
$$;

create or replace function public.decide_collection_rule_version(
  requested_version_id uuid,
  decision text,
  requested_decision_note text
)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  selected public.collection_rule_versions%rowtype;
begin
  perform private.require_administrator_aal2();
  if decision not in ('publish', 'reject') then raise exception 'Decisión inválida.'; end if;
  select * into selected from public.collection_rule_versions
  where id = requested_version_id and organization_id = current_org_id for update;
  if selected.id is null or selected.status <> 'pending_review' then
    raise exception 'La versión no está pendiente.';
  end if;
  if selected.created_by = current_actor_id then
    raise exception 'El autor no puede publicar su propia versión.' using errcode = '42501';
  end if;
  if decision = 'publish' then
    perform set_config('cobraclaro.approved_rule_publication', selected.id::text, true);
    update public.collection_rules set
      name = coalesce(nullif(trim(selected.configuration->>'name'), ''), name),
      offset_days = coalesce((selected.configuration->>'offsetDays')::integer, offset_days),
      channel = coalesce(nullif(selected.configuration->>'channel', ''), channel),
      template_name = nullif(trim(selected.configuration->>'templateName'), ''),
      active = coalesce((selected.configuration->>'active')::boolean, active),
      require_human_approval = coalesce(
        (selected.configuration->>'requireHumanApproval')::boolean,
        require_human_approval),
      version = version + 1, updated_at = clock_timestamp()
    where id = selected.rule_id and organization_id = current_org_id;
    update public.collection_rule_versions set status = 'superseded'
    where rule_id = selected.rule_id and status = 'published';
  end if;
  update public.collection_rule_versions set
    status = case when decision = 'publish' then 'published' else 'rejected' end,
    reviewed_by = current_actor_id, review_note = nullif(trim(requested_decision_note), ''),
    reviewed_at = clock_timestamp()
  where id = selected.id;
  return jsonb_build_object('versionId', selected.id, 'status',
    case when decision = 'publish' then 'published' else 'rejected' end);
end;
$$;

create or replace function private.enforce_collection_rule_publication()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.organizations
      where id = new.organization_id and enforce_rule_approval)
     and new.active
     and not exists (
       select 1 from public.collection_rule_versions version
       where version.rule_id = new.id
         and version.status = 'pending_review'
         and version.id::text = nullif(
           current_setting('cobraclaro.approved_rule_publication', true), '')
     ) then
    raise exception 'La organización exige publicar una versión aprobada.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger collection_rules_require_published_version
before insert or update on public.collection_rules
for each row execute function private.enforce_collection_rule_publication();
revoke all on function private.enforce_collection_rule_publication()
from public, anon, authenticated;
revoke all on function public.submit_collection_rule_version(uuid,jsonb),
  public.decide_collection_rule_version(uuid,text,text) from public, anon;
grant execute on function public.submit_collection_rule_version(uuid,jsonb),
  public.decide_collection_rule_version(uuid,text,text) to authenticated;

create table public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  payment_link_id uuid references public.payment_links(id) on delete restrict,
  invoice_id uuid references public.invoices(id) on delete restrict,
  provider_key text not null,
  provider_intent_id text,
  checkout_url text check (checkout_url is null or checkout_url ~ '^https://'),
  idempotency_key text not null,
  amount numeric(18, 4) not null check (amount > 0),
  currency text not null,
  status text not null default 'created'
    check (status in ('created', 'pending', 'authorized', 'paid', 'failed', 'cancelled', 'expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (organization_id, idempotency_key),
  unique (provider_key, provider_intent_id)
);
create table public.payment_provider_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  provider_key text not null,
  provider_event_id text not null,
  payment_intent_id uuid references public.payment_intents(id) on delete restrict,
  event_type text not null,
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  signature_valid boolean not null,
  received_at timestamptz not null default clock_timestamp(),
  unique (provider_key, provider_event_id)
);
create table public.payment_receipts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  payment_intent_id uuid not null unique references public.payment_intents(id) on delete restrict,
  provider_receipt_id text not null,
  document_path text,
  issued_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id, provider_receipt_id)
);
alter table public.payment_intents enable row level security;
alter table public.payment_provider_events enable row level security;
alter table public.payment_receipts enable row level security;
create policy "payment_intents_select_organization"
  on public.payment_intents
  for select to authenticated using (organization_id = public.current_organization_id());
create policy "payment_events_select_organization"
  on public.payment_provider_events
  for select to authenticated using (organization_id = public.current_organization_id());
create policy "payment_receipts_select_organization"
  on public.payment_receipts
  for select to authenticated using (organization_id = public.current_organization_id());
revoke insert, update, delete on public.payment_intents,
  public.payment_provider_events, public.payment_receipts from authenticated, anon;
grant select on public.payment_intents, public.payment_provider_events,
  public.payment_receipts to authenticated;

create or replace function public.prepare_payment_intent(
  requested_invoice_id uuid,
  requested_amount numeric,
  requested_provider_key text,
  requested_idempotency_key text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  current_org_id uuid := public.current_organization_id();
  selected_invoice public.invoices%rowtype;
  selected_intent public.payment_intents%rowtype;
begin
  if current_org_id is null or public.current_member_role() not in
      ('owner', 'admin', 'collector', 'sales') then
    raise exception 'La sesión no puede crear intentos de pago.' using errcode = '42501';
  end if;
  if requested_provider_key !~ '^[a-z0-9][a-z0-9-]{2,60}$'
     or length(trim(coalesce(requested_idempotency_key, ''))) < 8 then
    raise exception 'El proveedor o la clave idempotente no son válidos.';
  end if;
  select * into selected_invoice from public.invoices
  where id = requested_invoice_id and organization_id = current_org_id for update;
  if selected_invoice.id is null or selected_invoice.status not in ('pending', 'promised')
     or requested_amount <= 0 or requested_amount > selected_invoice.outstanding_amount then
    raise exception 'La factura o el importe del intento no son válidos.';
  end if;
  insert into public.payment_intents (
    organization_id, invoice_id, provider_key, idempotency_key,
    amount, currency, expires_at
  ) values (
    current_org_id, requested_invoice_id, requested_provider_key, requested_idempotency_key,
    requested_amount, selected_invoice.currency, clock_timestamp() + interval '30 minutes'
  ) on conflict (organization_id, idempotency_key) do nothing;
  select * into selected_intent from public.payment_intents
  where organization_id = current_org_id
    and payment_intents.idempotency_key = requested_idempotency_key
  for update;
  if selected_intent.invoice_id <> requested_invoice_id
     or selected_intent.amount <> requested_amount
     or selected_intent.provider_key <> requested_provider_key then
    raise exception 'La clave idempotente fue usada con otro intento.';
  end if;
  return jsonb_build_object(
    'intentId', selected_intent.id,
    'organizationId', selected_intent.organization_id,
    'amount', selected_intent.amount,
    'currency', selected_intent.currency,
    'status', selected_intent.status,
    'checkoutUrl', selected_intent.checkout_url,
    'expiresAt', selected_intent.expires_at
  );
end;
$$;
revoke all on function public.prepare_payment_intent(uuid,numeric,text,text)
from public, anon;
grant execute on function public.prepare_payment_intent(uuid,numeric,text,text)
to authenticated;

create or replace function public.apply_payment_provider_event(
  requested_organization_id uuid,
  requested_provider_key text,
  requested_event_id text,
  requested_intent_id uuid,
  requested_event_type text,
  requested_status text,
  requested_payload_sha256 text,
  signature_valid boolean
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  selected_intent public.payment_intents%rowtype;
  existing_event public.payment_provider_events%rowtype;
begin
  if not signature_valid or requested_payload_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'El evento del proveedor no tiene evidencia criptográfica válida.';
  end if;
  if requested_status not in
      ('created', 'pending', 'authorized', 'paid', 'failed', 'cancelled', 'expired') then
    raise exception 'El estado normalizado del proveedor no es válido.';
  end if;
  select * into selected_intent from public.payment_intents
  where id = requested_intent_id and organization_id = requested_organization_id for update;
  if selected_intent.id is null or selected_intent.provider_key <> requested_provider_key then
    raise exception 'El intento no pertenece al proveedor y organización indicados.';
  end if;
  insert into public.payment_provider_events (
    organization_id, provider_key, provider_event_id, payment_intent_id,
    event_type, payload_sha256, signature_valid
  ) values (requested_organization_id, requested_provider_key,
    requested_event_id, requested_intent_id, requested_event_type,
    requested_payload_sha256, true)
  on conflict (provider_key, provider_event_id) do nothing;
  if not found then
    select * into existing_event from public.payment_provider_events
    where provider_key = requested_provider_key
      and provider_event_id = requested_event_id;
    if existing_event.organization_id <> requested_organization_id
       or existing_event.payment_intent_id <> requested_intent_id
       or existing_event.payload_sha256 <> requested_payload_sha256 then
      raise exception 'El identificador del evento fue reutilizado con otro contenido.';
    end if;
    return jsonb_build_object('duplicate', true);
  end if;
  if (selected_intent.status = 'paid' and requested_status <> 'paid')
     or (selected_intent.status in ('failed', 'cancelled', 'expired')
       and requested_status <> selected_intent.status) then
    raise exception 'La transición del estado del pago no es válida.';
  end if;
  update public.payment_intents set status = requested_status,
    updated_at = clock_timestamp() where id = requested_intent_id;
  return jsonb_build_object('duplicate', false, 'intentId', requested_intent_id,
    'status', requested_status);
end;
$$;
revoke all on function public.apply_payment_provider_event(uuid,text,text,uuid,text,text,text,boolean)
from public, anon, authenticated;
grant execute on function public.apply_payment_provider_event(uuid,text,text,uuid,text,text,text,boolean)
to service_role;

create or replace function public.workspace_operational_health()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'computedAt', clock_timestamp(),
    'outboxPending', (select count(*) from public.outbox_events
      where organization_id = public.current_organization_id() and published_at is null),
    'outboxOldestSeconds', coalesce((select extract(epoch from
      clock_timestamp() - min(occurred_at))::integer from public.outbox_events
      where organization_id = public.current_organization_id() and published_at is null), 0),
    'messagesQueued', (select count(*) from public.message_events
      where organization_id = public.current_organization_id()
        and status in ('queued', 'failed')),
    'pendingApprovals', (select count(*) from public.financial_approval_requests
      where organization_id = public.current_organization_id()
        and status = 'pending' and expires_at > clock_timestamp()),
    'recentProviderFailures', (select count(*) from public.payment_provider_events
      where organization_id = public.current_organization_id()
        and event_type like '%failed%' and received_at > clock_timestamp() - interval '1 hour'),
    'documentsPending', (select count(*) from public.secure_documents
      where organization_id = public.current_organization_id() and status = 'pending'),
    'recentDocumentFailures', (select count(*) from public.secure_documents
      where organization_id = public.current_organization_id() and status = 'failed'
        and created_at > clock_timestamp() - interval '24 hours')
  )
$$;
revoke all on function public.workspace_operational_health() from public, anon;
grant execute on function public.workspace_operational_health() to authenticated;

alter table public.audit_events
  add column if not exists previous_hash text,
  add column if not exists event_hash text,
  add column if not exists chain_sequence bigint;

create or replace function private.compute_audit_event_hash(
  organization_id uuid, actor_id uuid, entity_type text, entity_id uuid,
  action text, metadata jsonb, created_at timestamptz, previous_hash text
)
returns text language sql immutable set search_path = public as $$
  select encode(digest(concat_ws('|', organization_id::text,
    coalesce(actor_id::text, ''), entity_type, coalesce(entity_id::text, ''),
    action, metadata::text,
    to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
    coalesce(previous_hash, '')), 'sha256'), 'hex')
$$;
revoke all on function private.compute_audit_event_hash(uuid,uuid,text,uuid,text,jsonb,timestamptz,text)
from public, anon, authenticated;

alter table public.audit_events disable trigger audit_events_are_immutable;
do $$
declare
  event record;
  prior text := null;
  prior_org uuid := null;
  next_sequence bigint := 0;
begin
  for event in select * from public.audit_events order by organization_id, id loop
    if event.organization_id is distinct from prior_org then
      prior := null;
      next_sequence := 0;
    end if;
    next_sequence := next_sequence + 1;
    update public.audit_events set previous_hash = prior,
      chain_sequence = next_sequence,
      event_hash = private.compute_audit_event_hash(event.organization_id,
        event.actor_id, event.entity_type, event.entity_id, event.action,
        event.metadata, event.created_at, prior) where id = event.id;
    prior := private.compute_audit_event_hash(event.organization_id,
      event.actor_id, event.entity_type, event.entity_id, event.action,
      event.metadata, event.created_at, prior);
    prior_org := event.organization_id;
  end loop;
end
$$;
alter table public.audit_events enable trigger audit_events_are_immutable;
create unique index audit_events_chain_sequence_unique
  on public.audit_events (organization_id, chain_sequence);

create or replace function private.chain_audit_event()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.organization_id::text, 0));
  select event_hash, chain_sequence into new.previous_hash, new.chain_sequence
  from public.audit_events where organization_id = new.organization_id
  order by chain_sequence desc limit 1;
  new.chain_sequence := coalesce(new.chain_sequence, 0) + 1;
  new.event_hash := private.compute_audit_event_hash(new.organization_id,
    new.actor_id, new.entity_type, new.entity_id, new.action, new.metadata,
    new.created_at, new.previous_hash);
  return new;
end;
$$;
create trigger audit_events_chain_hash
before insert on public.audit_events for each row execute function private.chain_audit_event();
revoke all on function private.chain_audit_event() from public, anon, authenticated;

create or replace function public.verify_workspace_audit_chain()
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare event record; prior text := null; failures integer := 0; checked integer := 0;
begin
  perform private.require_administrator_aal2();
  for event in select * from public.audit_events
    where organization_id = public.current_organization_id()
    order by chain_sequence loop
    checked := checked + 1;
    if event.previous_hash is distinct from prior or event.event_hash is distinct from
      private.compute_audit_event_hash(event.organization_id, event.actor_id,
        event.entity_type, event.entity_id, event.action, event.metadata,
        event.created_at, prior) then failures := failures + 1; end if;
    prior := event.event_hash;
  end loop;
  return jsonb_build_object('valid', failures = 0, 'eventsChecked', checked,
    'failures', failures, 'verifiedAt', clock_timestamp());
end;
$$;
revoke all on function public.verify_workspace_audit_chain() from public, anon;
grant execute on function public.verify_workspace_audit_chain() to authenticated;
