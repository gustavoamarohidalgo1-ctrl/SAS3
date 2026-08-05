-- migration-mode: expand
-- description: Ledger, reembolsos, conciliación, permisos, DLQ, SLO y retención financiera.

create table public.organization_role_permissions (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  role public.member_role not null,
  permission text not null check (permission in (
    'payments.create', 'payments.approve', 'payments.refund',
    'rules.draft', 'rules.publish', 'audit.verify', 'reconciliation.resolve'
  )),
  enabled boolean not null default true,
  created_at timestamptz not null default clock_timestamp(),
  primary key (organization_id, role, permission)
);
alter table public.organization_role_permissions enable row level security;
create policy "role_permissions_select_organization"
  on public.organization_role_permissions for select to authenticated
  using (organization_id = public.current_organization_id());
revoke insert, update, delete on public.organization_role_permissions from authenticated, anon;
grant select on public.organization_role_permissions to authenticated;

create or replace function public.current_member_has_permission(requested_permission text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select configured.enabled
    from public.organization_role_permissions configured
    where configured.organization_id = public.current_organization_id()
      and configured.role = public.current_member_role()
      and configured.permission = requested_permission),
    case requested_permission
      when 'payments.create' then public.current_member_role() in ('owner','admin','collector','sales')
      when 'payments.approve' then public.current_member_role() in ('owner','admin')
      when 'payments.refund' then public.current_member_role() in ('owner','admin')
      when 'rules.draft' then public.current_member_role() in ('owner','admin','collector')
      when 'rules.publish' then public.current_member_role() in ('owner','admin')
      when 'audit.verify' then public.current_member_role() in ('owner','admin')
      when 'reconciliation.resolve' then public.current_member_role() in ('owner','admin','collector')
      else false
    end)
$$;
revoke all on function public.current_member_has_permission(text) from public, anon;
grant execute on function public.current_member_has_permission(text) to authenticated;

create table public.ledger_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  name text not null,
  account_type text not null check (account_type in ('asset','liability','equity','income','expense')),
  currency text not null,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id, code, currency)
);
create table public.ledger_transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  source_type text not null check (source_type in ('payment','refund','chargeback','adjustment')),
  source_id uuid not null,
  description text not null,
  occurred_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id, source_type, source_id)
);
create table public.ledger_entries (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  transaction_id uuid not null references public.ledger_transactions(id) on delete restrict,
  account_id uuid not null references public.ledger_accounts(id) on delete restrict,
  direction text not null check (direction in ('debit','credit')),
  amount numeric(18,4) not null check (amount > 0),
  currency text not null,
  created_at timestamptz not null default clock_timestamp()
);
create index ledger_entries_transaction_idx on public.ledger_entries (transaction_id);
alter table public.ledger_accounts enable row level security;
alter table public.ledger_transactions enable row level security;
alter table public.ledger_entries enable row level security;
create policy "ledger_accounts_select_organization" on public.ledger_accounts
  for select to authenticated using (organization_id = public.current_organization_id());
create policy "ledger_transactions_select_organization" on public.ledger_transactions
  for select to authenticated using (organization_id = public.current_organization_id());
create policy "ledger_entries_select_organization" on public.ledger_entries
  for select to authenticated using (organization_id = public.current_organization_id());
revoke insert, update, delete on public.ledger_accounts, public.ledger_transactions,
  public.ledger_entries from authenticated, anon;
grant select on public.ledger_accounts, public.ledger_transactions,
  public.ledger_entries to authenticated;

create or replace function private.assert_balanced_ledger_transaction()
returns trigger language plpgsql security definer set search_path = public as $$
declare selected_transaction uuid := coalesce(new.transaction_id, old.transaction_id);
begin
  if exists (select 1 from public.ledger_entries entry
      where entry.transaction_id = selected_transaction
      group by entry.currency
      having sum(case when direction = 'debit' then amount else -amount end) <> 0) then
    raise exception 'El asiento contable no está balanceado.';
  end if;
  return null;
end;
$$;
create constraint trigger ledger_transaction_must_balance
after insert or update or delete on public.ledger_entries deferrable initially deferred
for each row execute function private.assert_balanced_ledger_transaction();
revoke all on function private.assert_balanced_ledger_transaction() from public, anon, authenticated;

create or replace function private.post_payment_to_ledger()
returns trigger language plpgsql security definer set search_path = public as $$
declare cash_account uuid; receivable_account uuid; transaction_id uuid;
begin
  insert into public.ledger_accounts (organization_id, code, name, account_type, currency)
  values (new.organization_id, '1100', 'Caja y bancos', 'asset', new.currency)
  on conflict (organization_id, code, currency) do update set name = excluded.name
  returning id into cash_account;
  insert into public.ledger_accounts (organization_id, code, name, account_type, currency)
  values (new.organization_id, '1200', 'Cuentas por cobrar', 'asset', new.currency)
  on conflict (organization_id, code, currency) do update set name = excluded.name
  returning id into receivable_account;
  insert into public.ledger_transactions
    (organization_id, source_type, source_id, description, occurred_at)
  values (new.organization_id, 'payment', new.id, 'Cobro registrado', new.paid_at)
  on conflict (organization_id, source_type, source_id) do update set description = excluded.description
  returning id into transaction_id;
  insert into public.ledger_entries
    (organization_id, transaction_id, account_id, direction, amount, currency)
  values
    (new.organization_id, transaction_id, cash_account, 'debit', new.amount, new.currency),
    (new.organization_id, transaction_id, receivable_account, 'credit', new.amount, new.currency);
  return new;
end;
$$;
create trigger payments_post_to_ledger after insert on public.payments
for each row execute function private.post_payment_to_ledger();
revoke all on function private.post_payment_to_ledger() from public, anon, authenticated;

create table public.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  payment_id uuid not null references public.payments(id) on delete restrict,
  amount numeric(18,4) not null check (amount > 0),
  currency text not null,
  reason text not null check (length(trim(reason)) between 10 and 1000),
  status text not null default 'pending_approval'
    check (status in ('pending_approval','approved','processing','refunded','rejected','failed')),
  requested_by uuid not null references public.profiles(id) on delete restrict,
  decided_by uuid references public.profiles(id) on delete restrict,
  provider_refund_id text,
  decided_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create table public.payment_chargebacks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  payment_intent_id uuid not null references public.payment_intents(id) on delete restrict,
  provider_case_id text not null,
  amount numeric(18,4) not null check (amount > 0),
  currency text not null,
  status text not null check (status in ('opened','evidence_due','won','lost','closed')),
  evidence_due_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (organization_id, provider_case_id)
);
create table public.payment_reconciliation_exceptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  payment_intent_id uuid references public.payment_intents(id) on delete cascade,
  exception_type text not null check (exception_type in (
    'provider_paid_unposted','amount_mismatch','currency_mismatch','orphan_event','missing_receipt'
  )),
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open','investigating','resolved','ignored')),
  resolved_by uuid references public.profiles(id) on delete restrict,
  resolution_note text,
  detected_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz,
  unique nulls not distinct (organization_id, payment_intent_id, exception_type, status)
);
alter table public.payment_refunds enable row level security;
alter table public.payment_chargebacks enable row level security;
alter table public.payment_reconciliation_exceptions enable row level security;
create policy "payment_refunds_select_organization" on public.payment_refunds
  for select to authenticated using (organization_id = public.current_organization_id());
create policy "payment_chargebacks_select_organization" on public.payment_chargebacks
  for select to authenticated using (organization_id = public.current_organization_id());
create policy "payment_reconciliation_select_organization" on public.payment_reconciliation_exceptions
  for select to authenticated using (organization_id = public.current_organization_id());
revoke insert, update, delete on public.payment_refunds, public.payment_chargebacks,
  public.payment_reconciliation_exceptions from authenticated, anon;
grant select on public.payment_refunds, public.payment_chargebacks,
  public.payment_reconciliation_exceptions to authenticated;

create or replace function public.request_payment_refund(
  requested_payment_id uuid, requested_amount numeric, requested_reason text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  selected public.payments%rowtype;
  refund_id uuid;
begin
  if not public.current_member_has_permission('payments.refund') then
    raise exception 'El rol no puede solicitar devoluciones.' using errcode = '42501';
  end if;
  select * into selected from public.payments where id = requested_payment_id
    and organization_id = current_org_id;
  if selected.id is null or requested_amount <= 0 or requested_amount > selected.amount
     or length(trim(coalesce(requested_reason,''))) not between 10 and 1000 then
    raise exception 'La devolución no es válida.';
  end if;
  insert into public.payment_refunds
    (organization_id, payment_id, amount, currency, reason, requested_by)
  values (current_org_id, selected.id, requested_amount, selected.currency,
    trim(requested_reason), current_actor_id) returning id into refund_id;
  return jsonb_build_object('refundId', refund_id, 'status', 'pending_approval');
end;
$$;

create or replace function public.decide_payment_refund(
  requested_refund_id uuid, decision text, decision_note text
)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  selected public.payment_refunds%rowtype;
begin
  perform private.require_administrator_aal2();
  if not public.current_member_has_permission('payments.approve') then
    raise exception 'El rol no puede decidir devoluciones.' using errcode = '42501';
  end if;
  select * into selected from public.payment_refunds where id = requested_refund_id
    and organization_id = current_org_id for update;
  if selected.id is null or selected.status <> 'pending_approval' or selected.requested_by = current_actor_id
     or decision not in ('approve','reject') or length(trim(coalesce(decision_note,''))) < 5 then
    raise exception 'La decisión de devolución no es válida.';
  end if;
  update public.payment_refunds set status = case when decision='approve' then 'approved' else 'rejected' end,
    decided_by = current_actor_id, decided_at = clock_timestamp()
  where id = selected.id;
  return jsonb_build_object('refundId', selected.id, 'status',
    case when decision='approve' then 'approved' else 'rejected' end);
end;
$$;
revoke all on function public.request_payment_refund(uuid,numeric,text),
  public.decide_payment_refund(uuid,text,text) from public, anon;
grant execute on function public.request_payment_refund(uuid,numeric,text),
  public.decide_payment_refund(uuid,text,text) to authenticated;

create or replace function private.post_refund_to_ledger()
returns trigger language plpgsql security definer set search_path = public as $$
declare cash_account uuid; receivable_account uuid; transaction_id uuid;
begin
  if new.status <> 'refunded' or old.status = 'refunded' then return new; end if;
  select id into cash_account from public.ledger_accounts where organization_id = new.organization_id
    and code = '1100' and currency = new.currency;
  select id into receivable_account from public.ledger_accounts where organization_id = new.organization_id
    and code = '1200' and currency = new.currency;
  if cash_account is null or receivable_account is null then
    raise exception 'No existen cuentas contables para la devolución.';
  end if;
  insert into public.ledger_transactions
    (organization_id, source_type, source_id, description, occurred_at)
  values (new.organization_id, 'refund', new.id, 'Devolución completada', clock_timestamp())
  returning id into transaction_id;
  insert into public.ledger_entries
    (organization_id, transaction_id, account_id, direction, amount, currency)
  values (new.organization_id, transaction_id, receivable_account, 'debit', new.amount, new.currency),
    (new.organization_id, transaction_id, cash_account, 'credit', new.amount, new.currency);
  return new;
end;
$$;
create trigger refunds_post_to_ledger after update of status on public.payment_refunds
for each row execute function private.post_refund_to_ledger();
revoke all on function private.post_refund_to_ledger() from public, anon, authenticated;

create table public.payment_status_transitions (
  from_status text not null,
  to_status text not null,
  terminal boolean not null default false,
  primary key (from_status, to_status)
);
insert into public.payment_status_transitions (from_status, to_status, terminal) values
  ('created','pending',false),('created','authorized',false),('created','paid',true),
  ('created','failed',true),('created','cancelled',true),('created','expired',true),
  ('pending','authorized',false),('pending','paid',true),('pending','failed',true),
  ('pending','cancelled',true),('pending','expired',true),
  ('authorized','paid',true),('authorized','failed',true),('authorized','cancelled',true),
  ('paid','paid',true),('failed','failed',true),('cancelled','cancelled',true),('expired','expired',true);
revoke all on public.payment_status_transitions from anon, authenticated;

create or replace function private.enforce_payment_intent_status_transition()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and not exists (
    select 1 from public.payment_status_transitions transition
    where transition.from_status = old.status and transition.to_status = new.status
  ) then
    raise exception 'La transición del estado del pago no está permitida.';
  end if;
  return new;
end;
$$;
create trigger payment_intents_enforce_status_transition
before update of status on public.payment_intents
for each row execute function private.enforce_payment_intent_status_transition();
revoke all on function private.enforce_payment_intent_status_transition()
from public, anon, authenticated;

create table public.dead_letter_events (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations(id) on delete cascade,
  source text not null,
  source_event_id text not null,
  payload jsonb not null,
  attempts integer not null check (attempts > 0),
  last_error text not null,
  status text not null default 'open' check (status in ('open','replayed','discarded')),
  created_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz,
  unique nulls not distinct (organization_id, source, source_event_id)
);
alter table public.dead_letter_events enable row level security;
create policy "dead_letters_select_organization" on public.dead_letter_events
  for select to authenticated using (organization_id = public.current_organization_id());
revoke insert, update, delete on public.dead_letter_events from authenticated, anon;
grant select on public.dead_letter_events to authenticated;

create table public.audit_chain_anchors (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  chain_sequence bigint not null,
  root_hash text not null check (root_hash ~ '^[0-9a-f]{64}$'),
  external_reference text,
  anchored_by uuid not null references public.profiles(id) on delete restrict,
  anchored_at timestamptz not null default clock_timestamp(),
  unique (organization_id, chain_sequence)
);
create table public.financial_retention_policies (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  provider_event_days integer not null default 730 check (provider_event_days between 365 and 3650),
  receipt_days integer not null default 3650 check (receipt_days between 365 and 7300),
  audit_days integer not null default 3650 check (audit_days between 365 and 7300),
  legal_hold boolean not null default false,
  updated_at timestamptz not null default clock_timestamp()
);
create table public.financial_slo_windows (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  window_started_at timestamptz not null,
  window_ended_at timestamptz not null,
  intents_created bigint not null default 0,
  intents_confirmed bigint not null default 0,
  webhooks_received bigint not null default 0,
  webhooks_rejected bigint not null default 0,
  confirmation_p95_ms integer,
  reconciliation_p95_ms integer,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id, window_started_at, window_ended_at)
);
alter table public.audit_chain_anchors enable row level security;
alter table public.financial_retention_policies enable row level security;
alter table public.financial_slo_windows enable row level security;
create policy "audit_anchors_select_organization" on public.audit_chain_anchors
  for select to authenticated using (organization_id = public.current_organization_id());
create policy "retention_select_organization" on public.financial_retention_policies
  for select to authenticated using (organization_id = public.current_organization_id());
create policy "financial_slo_select_organization" on public.financial_slo_windows
  for select to authenticated using (organization_id = public.current_organization_id());
revoke insert, update, delete on public.audit_chain_anchors,
  public.financial_retention_policies, public.financial_slo_windows from authenticated, anon;
grant select on public.audit_chain_anchors, public.financial_retention_policies,
  public.financial_slo_windows to authenticated;

create or replace function public.anchor_workspace_audit_chain(external_reference text default null)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare
  current_org_id uuid := public.current_organization_id();
  current_actor_id uuid := auth.uid();
  selected record;
begin
  perform private.require_administrator_aal2();
  if not public.current_member_has_permission('audit.verify') then
    raise exception 'El rol no puede anclar auditoría.' using errcode = '42501';
  end if;
  select chain_sequence, event_hash into selected from public.audit_events
  where organization_id = current_org_id order by chain_sequence desc limit 1;
  if selected.chain_sequence is null then raise exception 'No existen eventos para anclar.'; end if;
  insert into public.audit_chain_anchors
    (organization_id, chain_sequence, root_hash, external_reference, anchored_by)
  values (current_org_id, selected.chain_sequence, selected.event_hash,
    nullif(trim(external_reference),''), current_actor_id)
  on conflict (organization_id, chain_sequence) do nothing;
  return jsonb_build_object('chainSequence', selected.chain_sequence,
    'rootHash', selected.event_hash);
end;
$$;
revoke all on function public.anchor_workspace_audit_chain(text) from public, anon;
grant execute on function public.anchor_workspace_audit_chain(text) to authenticated;

create or replace function public.detect_payment_reconciliation_exceptions()
returns jsonb language plpgsql security definer set search_path = public as $$
declare current_org_id uuid := public.current_organization_id(); inserted_count integer;
begin
  if not public.current_member_has_permission('reconciliation.resolve') then
    raise exception 'El rol no puede ejecutar conciliación.' using errcode = '42501';
  end if;
  insert into public.payment_reconciliation_exceptions
    (organization_id, payment_intent_id, exception_type, details)
  select intent.organization_id, intent.id, 'provider_paid_unposted',
    jsonb_build_object('invoiceId', intent.invoice_id, 'amount', intent.amount,
      'currency', intent.currency)
  from public.payment_intents intent
  where intent.organization_id = current_org_id and intent.status = 'paid'
    and not exists (select 1 from public.payments payment
      where payment.organization_id = intent.organization_id
        and payment.invoice_id = intent.invoice_id
        and payment.amount = intent.amount and payment.currency = intent.currency)
  on conflict do nothing;
  get diagnostics inserted_count = row_count;
  return jsonb_build_object('detected', inserted_count);
end;
$$;
revoke all on function public.detect_payment_reconciliation_exceptions() from public, anon;
grant execute on function public.detect_payment_reconciliation_exceptions() to authenticated;

create table public.payment_provider_events_archive (
  id bigint not null,
  organization_id uuid not null,
  provider_key text not null,
  provider_event_id text not null,
  event_type text not null,
  payload_sha256 text not null,
  received_at timestamptz not null,
  archived_at timestamptz not null default clock_timestamp()
) partition by range (received_at);
create table public.payment_provider_events_archive_2026
  partition of public.payment_provider_events_archive
  for values from ('2026-01-01') to ('2027-01-01');
create table public.payment_provider_events_archive_default
  partition of public.payment_provider_events_archive default;
alter table public.payment_provider_events_archive enable row level security;
revoke all on public.payment_provider_events_archive,
  public.payment_provider_events_archive_2026,
  public.payment_provider_events_archive_default from anon, authenticated;

alter table public.organizations
  add column if not exists online_payments_enabled boolean not null default false,
  add column if not exists payment_provider_key text;

create or replace function public.resolve_portal_session(raw_session text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare selected_session record; response jsonb;
begin
  if length(coalesce(raw_session, '')) <> 64 then return null; end if;
  select portal_session.id, portal_session.organization_id,
    portal_session.client_id, portal_session.expires_at into selected_session
  from public.portal_sessions portal_session
  where portal_session.session_hash = encode(digest(raw_session, 'sha256'), 'hex')
    and portal_session.revoked_at is null and portal_session.expires_at > clock_timestamp()
  for update;
  if not found then return null; end if;
  update public.portal_sessions set last_accessed_at = clock_timestamp()
  where id = selected_session.id;
  select jsonb_build_object(
    'client', jsonb_build_object('name', client.legal_name, 'contactName', client.contact_name),
    'currency', organization.currency, 'expiresAt', selected_session.expires_at,
    'paymentsEnabled', organization.online_payments_enabled
      and organization.payment_provider_key is not null,
    'invoices', coalesce((select jsonb_agg(jsonb_build_object(
      'id', invoice.id, 'number', invoice.number, 'issuedAt', invoice.issued_at,
      'dueAt', invoice.due_at, 'outstandingAmount', invoice.outstanding_amount,
      'currency', invoice.currency) order by invoice.due_at)
      from public.invoices invoice
      where invoice.organization_id = selected_session.organization_id
        and invoice.client_id = selected_session.client_id
        and invoice.status in ('pending','promised') and invoice.deleted_at is null), '[]'::jsonb)
  ) into response from public.clients client
  join public.organizations organization on organization.id = client.organization_id
  where client.id = selected_session.client_id
    and client.organization_id = selected_session.organization_id and client.deleted_at is null;
  return response;
end;
$$;

create or replace function public.prepare_portal_payment_intent(
  raw_session text, requested_invoice_id uuid, requested_idempotency_key text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare selected_session record; selected_invoice public.invoices%rowtype;
  selected_organization public.organizations%rowtype; selected_intent public.payment_intents%rowtype;
begin
  if length(coalesce(raw_session,'')) <> 64 or length(trim(coalesce(requested_idempotency_key,''))) < 8 then
    raise exception 'La sesión o clave idempotente no es válida.';
  end if;
  select organization_id, client_id into selected_session from public.portal_sessions
  where session_hash = encode(digest(raw_session,'sha256'),'hex')
    and revoked_at is null and expires_at > clock_timestamp() for update;
  if selected_session.organization_id is null then raise exception 'La sesión expiró.'; end if;
  select * into selected_organization from public.organizations
  where id = selected_session.organization_id;
  if not selected_organization.online_payments_enabled
     or selected_organization.payment_provider_key is null then
    raise exception 'El pago en línea no está habilitado.';
  end if;
  select * into selected_invoice from public.invoices
  where id = requested_invoice_id and organization_id = selected_session.organization_id
    and client_id = selected_session.client_id and status in ('pending','promised')
    and deleted_at is null for update;
  if selected_invoice.id is null then raise exception 'La factura no está disponible.'; end if;
  insert into public.payment_intents
    (organization_id, payment_link_id, invoice_id, provider_key, idempotency_key,
     amount, currency, expires_at)
  select selected_session.organization_id, portal.payment_link_id, selected_invoice.id,
    selected_organization.payment_provider_key, requested_idempotency_key,
    selected_invoice.outstanding_amount, selected_invoice.currency,
    clock_timestamp() + interval '30 minutes'
  from public.portal_sessions portal
  where portal.session_hash = encode(digest(raw_session,'sha256'),'hex')
  on conflict (organization_id, idempotency_key) do nothing;
  select * into selected_intent from public.payment_intents intent
  where intent.organization_id = selected_session.organization_id
    and intent.idempotency_key = requested_idempotency_key for update;
  if selected_intent.invoice_id <> requested_invoice_id then
    raise exception 'La clave idempotente fue usada con otra factura.';
  end if;
  return jsonb_build_object('intentId', selected_intent.id,
    'organizationId', selected_intent.organization_id,
    'providerKey', selected_intent.provider_key, 'amount', selected_intent.amount,
    'currency', selected_intent.currency, 'checkoutUrl', selected_intent.checkout_url,
    'expiresAt', selected_intent.expires_at);
end;
$$;
revoke all on function public.prepare_portal_payment_intent(text,uuid,text)
from public, anon, authenticated;
grant execute on function public.prepare_portal_payment_intent(text,uuid,text) to service_role;

create or replace function public.collection_rule_version_queue()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', version.id, 'ruleId', version.rule_id, 'ruleName', rule.name,
    'version', version.version, 'configuration', version.configuration,
    'status', version.status, 'createdAt', version.created_at
  ) order by version.created_at desc), '[]'::jsonb)
  from public.collection_rule_versions version
  join public.collection_rules rule on rule.id = version.rule_id
  where version.organization_id = public.current_organization_id()
    and version.status = 'pending_review'
$$;
revoke all on function public.collection_rule_version_queue() from public, anon;
grant execute on function public.collection_rule_version_queue() to authenticated;

create or replace function public.resolve_payment_reconciliation_exception(
  requested_exception_id uuid, decision text, note text
)
returns void language plpgsql security definer set search_path = public as $$
declare
  current_actor_id uuid := auth.uid();
begin
  if not public.current_member_has_permission('reconciliation.resolve')
     or decision not in ('resolve','ignore') or length(trim(coalesce(note,''))) < 10 then
    raise exception 'La resolución de conciliación no es válida.' using errcode = '42501';
  end if;
  update public.payment_reconciliation_exceptions set
    status = case when decision='resolve' then 'resolved' else 'ignored' end,
    resolved_by = current_actor_id, resolution_note = trim(note), resolved_at = clock_timestamp()
  where id = requested_exception_id and organization_id = public.current_organization_id()
    and status in ('open','investigating');
  if not found then raise exception 'La excepción no está disponible.'; end if;
end;
$$;

create or replace function public.financial_slo_snapshot()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'windowStartedAt', clock_timestamp() - interval '24 hours',
    'windowEndedAt', clock_timestamp(),
    'intentsCreated', (select count(*) from public.payment_intents where
      organization_id=public.current_organization_id() and created_at > clock_timestamp()-interval '24 hours'),
    'intentsConfirmed', (select count(*) from public.payment_intents where
      organization_id=public.current_organization_id() and status='paid'
      and updated_at > clock_timestamp()-interval '24 hours'),
    'webhooksReceived', (select count(*) from public.payment_provider_events where
      organization_id=public.current_organization_id() and received_at > clock_timestamp()-interval '24 hours'),
    'openReconciliationExceptions', (select count(*) from public.payment_reconciliation_exceptions
      where organization_id=public.current_organization_id() and status in ('open','investigating')),
    'deadLetters', (select count(*) from public.dead_letter_events where
      organization_id=public.current_organization_id() and status='open')
  )
$$;

create or replace function public.decide_dead_letter_event(
  requested_event_id bigint, decision text, note text
)
returns void language plpgsql security definer set search_path = public, private as $$
declare selected public.dead_letter_events%rowtype;
  selected_intent public.payment_intents%rowtype;
begin
  perform private.require_administrator_aal2();
  if decision not in ('replay','discard') or length(trim(coalesce(note,''))) < 10 then
    raise exception 'La decisión sobre el evento no es válida.';
  end if;
  select * into selected from public.dead_letter_events where id=requested_event_id
    and organization_id=public.current_organization_id() and status='open' for update;
  if selected.id is null then raise exception 'El evento no está disponible.'; end if;
  if decision='replay' then
    if selected.source='payment-refund' then
      update public.payment_refunds set status='approved'
      where id=(selected.payload->>'id')::uuid
        and organization_id=selected.organization_id and status='failed';
      if not found then raise exception 'La devolución ya no admite replay.'; end if;
    elsif selected.source='payment-webhook' then
      select * into selected_intent from public.payment_intents intent
      where intent.organization_id=selected.organization_id
        and intent.provider_key=selected.payload->>'providerKey'
        and intent.provider_intent_id=selected.payload->'event'->>'providerIntentId';
      if selected_intent.id is null then raise exception 'El intento del webhook no existe.'; end if;
      perform public.apply_payment_provider_event(selected.organization_id,
        selected.payload->>'providerKey',selected.payload->'event'->>'eventId',
        selected_intent.id,selected.payload->'event'->>'eventType',
        selected.payload->'event'->>'status',selected.payload->>'payloadSha256',true);
      if selected.payload->'event'->'receipt' is not null then
        insert into public.payment_receipts (organization_id,payment_intent_id,
          provider_receipt_id,document_path,issued_at)
        values (selected.organization_id,selected_intent.id,
          selected.payload->'event'->'receipt'->>'providerReceiptId',
          selected.payload->'event'->'receipt'->>'documentUrl',
          (selected.payload->'event'->'receipt'->>'issuedAt')::timestamptz)
        on conflict (payment_intent_id) do nothing;
      end if;
      if selected.payload->'event'->'chargeback' is not null then
        insert into public.payment_chargebacks (organization_id,payment_intent_id,
          provider_case_id,amount,currency,status,evidence_due_at)
        values (selected.organization_id,selected_intent.id,
          selected.payload->'event'->'chargeback'->>'providerCaseId',
          (selected.payload->'event'->'chargeback'->>'amount')::numeric,
          selected.payload->'event'->'chargeback'->>'currency',
          selected.payload->'event'->'chargeback'->>'status',
          (selected.payload->'event'->'chargeback'->>'evidenceDueAt')::timestamptz)
        on conflict (organization_id,provider_case_id) do update set
          status=excluded.status,evidence_due_at=excluded.evidence_due_at,
          updated_at=clock_timestamp();
      end if;
    else
      raise exception 'No existe un replay seguro para la fuente %.', selected.source;
    end if;
  end if;
  update public.dead_letter_events set status=case when decision='replay' then 'replayed' else 'discarded' end,
    resolved_at=clock_timestamp() where id=selected.id;
end;
$$;

create or replace function public.configure_role_permission(
  requested_role public.member_role, requested_permission text, enabled boolean
)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  perform private.require_administrator_aal2();
  insert into public.organization_role_permissions
    (organization_id, role, permission, enabled)
  values (public.current_organization_id(), requested_role, requested_permission, enabled)
  on conflict (organization_id, role, permission) do update set enabled=excluded.enabled;
end;
$$;

revoke all on function public.resolve_payment_reconciliation_exception(uuid,text,text),
  public.financial_slo_snapshot(), public.decide_dead_letter_event(bigint,text,text),
  public.configure_role_permission(public.member_role,text,boolean) from public, anon;
grant execute on function public.resolve_payment_reconciliation_exception(uuid,text,text),
  public.financial_slo_snapshot(), public.decide_dead_letter_event(bigint,text,text),
  public.configure_role_permission(public.member_role,text,boolean) to authenticated;

create or replace function public.archive_expired_financial_events(cutoff timestamptz)
returns bigint language plpgsql security definer set search_path = public as $$
declare moved bigint;
begin
  if auth.role() <> 'service_role' then raise exception 'Solo el servicio puede archivar.' using errcode='42501'; end if;
  insert into public.payment_provider_events_archive
    (id,organization_id,provider_key,provider_event_id,event_type,payload_sha256,received_at)
  select event.id,event.organization_id,event.provider_key,event.provider_event_id,
    event.event_type,event.payload_sha256,event.received_at
  from public.payment_provider_events event
  join public.financial_retention_policies policy on policy.organization_id=event.organization_id
  where not policy.legal_hold and event.received_at < cutoff
    and event.received_at < clock_timestamp()-(policy.provider_event_days||' days')::interval
  on conflict do nothing;
  get diagnostics moved = row_count;
  delete from public.payment_provider_events event using public.financial_retention_policies policy
  where policy.organization_id=event.organization_id and not policy.legal_hold
    and event.received_at < cutoff
    and event.received_at < clock_timestamp()-(policy.provider_event_days||' days')::interval;
  return moved;
end;
$$;
revoke all on function public.archive_expired_financial_events(timestamptz)
from public, anon, authenticated;
grant execute on function public.archive_expired_financial_events(timestamptz) to service_role;

-- Índices operativos para que las colas y paneles financieros conserven
-- latencia predecible al crecer el historial.
create index payment_intents_operations_idx on public.payment_intents
  (organization_id, status, updated_at desc);
create index payment_refunds_operations_idx on public.payment_refunds
  (organization_id, status, created_at desc);
create index payment_reconciliation_operations_idx on public.payment_reconciliation_exceptions
  (organization_id, status, detected_at desc);
create index dead_letter_events_operations_idx on public.dead_letter_events
  (organization_id, status, created_at desc);
create index ledger_transactions_timeline_idx on public.ledger_transactions
  (organization_id, occurred_at desc);

-- El anclaje automático representa al servicio externo, no suplanta a una
-- persona. Los anclajes manuales existentes siguen conservando anchored_by.
alter table public.audit_chain_anchors
  alter column anchored_by drop not null,
  add column anchor_source text not null default 'administrator'
    check (anchor_source in ('administrator','external-worker'));

create or replace function public.record_external_audit_anchor(
  requested_organization_id uuid, requested_sequence bigint,
  requested_root_hash text, requested_external_reference text
)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servicio puede registrar anclajes externos.' using errcode='42501';
  end if;
  if length(trim(coalesce(requested_external_reference,''))) < 3
     or not exists (select 1 from public.audit_events event
       where event.organization_id=requested_organization_id
         and event.chain_sequence=requested_sequence
         and event.event_hash=requested_root_hash) then
    raise exception 'El anclaje externo no corresponde a la cadena de auditoría.';
  end if;
  insert into public.audit_chain_anchors
    (organization_id,chain_sequence,root_hash,external_reference,anchored_by,anchor_source)
  values (requested_organization_id,requested_sequence,requested_root_hash,
    trim(requested_external_reference),null,'external-worker')
  on conflict (organization_id,chain_sequence) do update
    set external_reference=excluded.external_reference,
        anchor_source='external-worker';
end;
$$;
revoke all on function public.record_external_audit_anchor(uuid,bigint,text,text)
from public, anon, authenticated;
grant execute on function public.record_external_audit_anchor(uuid,bigint,text,text) to service_role;

insert into public.financial_retention_policies (organization_id)
select id from public.organizations on conflict (organization_id) do nothing;

create or replace function private.initialize_financial_retention_policy()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.financial_retention_policies (organization_id)
  values (new.id) on conflict (organization_id) do nothing;
  return new;
end;
$$;
create trigger organizations_initialize_financial_retention
after insert on public.organizations for each row
execute function private.initialize_financial_retention_policy();
revoke all on function private.initialize_financial_retention_policy()
from public, anon, authenticated;

create or replace function public.capture_financial_slo_windows()
returns bigint language plpgsql security definer set search_path = public as $$
declare captured bigint; window_start timestamptz := date_trunc('hour',clock_timestamp());
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servicio puede capturar SLO financieros.' using errcode='42501';
  end if;
  insert into public.financial_slo_windows
    (organization_id,window_started_at,window_ended_at,intents_created,
     intents_confirmed,webhooks_received,webhooks_rejected)
  select organization.id,window_start,window_start+interval '1 hour',
    (select count(*) from public.payment_intents intent where
      intent.organization_id=organization.id and intent.created_at>=window_start
      and intent.created_at<window_start+interval '1 hour'),
    (select count(*) from public.payment_intents intent where
      intent.organization_id=organization.id and intent.status='paid'
      and intent.updated_at>=window_start and intent.updated_at<window_start+interval '1 hour'),
    (select count(*) from public.payment_provider_events event where
      event.organization_id=organization.id and event.received_at>=window_start
      and event.received_at<window_start+interval '1 hour'),
    (select count(*) from public.dead_letter_events dead where
      dead.organization_id=organization.id and dead.source='payment-webhook'
      and dead.created_at>=window_start and dead.created_at<window_start+interval '1 hour')
  from public.organizations organization
  on conflict (organization_id,window_started_at,window_ended_at) do update set
    intents_created=excluded.intents_created,intents_confirmed=excluded.intents_confirmed,
    webhooks_received=excluded.webhooks_received,webhooks_rejected=excluded.webhooks_rejected;
  get diagnostics captured = row_count;
  return captured;
end;
$$;
revoke all on function public.capture_financial_slo_windows() from public, anon, authenticated;
grant execute on function public.capture_financial_slo_windows() to service_role;

create or replace function public.claim_approved_payment_refunds(batch_size integer default 20)
returns jsonb language plpgsql security definer set search_path = public as $$
declare claimed jsonb;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servicio puede reclamar devoluciones.' using errcode='42501';
  end if;
  if batch_size not between 1 and 100 then raise exception 'Lote de devoluciones inválido.'; end if;
  with selected as (
    select refund.id from public.payment_refunds refund
    where refund.status='approved' order by refund.created_at
    for update skip locked limit batch_size
  ), updated as (
    update public.payment_refunds refund set status='processing'
    from selected where refund.id=selected.id returning refund.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',refund.id,'organizationId',refund.organization_id,'paymentId',refund.payment_id,
    'amount',refund.amount,'currency',refund.currency,'reason',refund.reason,
    'providerKey',intent.provider_key,'providerIntentId',intent.provider_intent_id
  ) order by refund.created_at),'[]'::jsonb) into claimed
  from updated refund
  join public.payments payment on payment.id=refund.payment_id
  left join lateral (select candidate.provider_key,candidate.provider_intent_id
    from public.payment_intents candidate where candidate.organization_id=refund.organization_id
      and candidate.invoice_id=payment.invoice_id and candidate.status='paid'
      and candidate.provider_intent_id is not null order by candidate.updated_at desc limit 1) intent on true;
  return claimed;
end;
$$;
revoke all on function public.claim_approved_payment_refunds(integer) from public, anon, authenticated;
grant execute on function public.claim_approved_payment_refunds(integer) to service_role;

create or replace function public.workspace_operational_health()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'computedAt', clock_timestamp(),
    'outboxPending', (select count(*) from public.outbox_events where
      organization_id=public.current_organization_id() and published_at is null),
    'outboxOldestSeconds', coalesce((select extract(epoch from clock_timestamp()-min(occurred_at))::integer
      from public.outbox_events where organization_id=public.current_organization_id()
      and published_at is null),0),
    'messagesQueued', (select count(*) from public.message_events where
      organization_id=public.current_organization_id() and status in ('queued','failed')),
    'pendingApprovals', (select count(*) from public.financial_approval_requests where
      organization_id=public.current_organization_id() and status='pending'
      and expires_at>clock_timestamp()),
    'recentProviderFailures', (select count(*) from public.payment_provider_events where
      organization_id=public.current_organization_id() and event_type like '%failed%'
      and received_at>clock_timestamp()-interval '1 hour'),
    'documentsPending', (select count(*) from public.secure_documents where
      organization_id=public.current_organization_id() and status='pending'),
    'recentDocumentFailures', (select count(*) from public.secure_documents where
      organization_id=public.current_organization_id() and status='failed'
      and created_at>clock_timestamp()-interval '24 hours'),
    'openReconciliationExceptions', (select count(*) from public.payment_reconciliation_exceptions where
      organization_id=public.current_organization_id() and status in ('open','investigating')),
    'deadLetters', (select count(*) from public.dead_letter_events where
      organization_id=public.current_organization_id() and status='open')
  )
$$;
