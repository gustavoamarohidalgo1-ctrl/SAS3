-- migration-mode: expand
-- description: Liquidaciones, cierre contable, seguridad adaptativa, resiliencia y exportación financiera.

alter table public.organization_role_permissions
  drop constraint organization_role_permissions_permission_check;
alter table public.organization_role_permissions
  add constraint organization_role_permissions_permission_check check (permission in (
    'payments.create','payments.approve','payments.refund','rules.draft','rules.publish',
    'audit.verify','reconciliation.resolve','periods.close','settlements.reconcile',
    'chargebacks.manage','policies.manage','exports.create','incidents.manage'
  ));

create or replace function public.current_member_has_permission(requested_permission text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select configured.enabled
    from public.organization_role_permissions configured
    where configured.organization_id=public.current_organization_id()
      and configured.role=public.current_member_role()
      and configured.permission=requested_permission),
    case requested_permission
      when 'payments.create' then public.current_member_role() in ('owner','admin','collector','sales')
      when 'payments.approve' then public.current_member_role() in ('owner','admin')
      when 'payments.refund' then public.current_member_role() in ('owner','admin')
      when 'rules.draft' then public.current_member_role() in ('owner','admin','collector')
      when 'rules.publish' then public.current_member_role() in ('owner','admin')
      when 'audit.verify' then public.current_member_role() in ('owner','admin')
      when 'reconciliation.resolve' then public.current_member_role() in ('owner','admin','collector')
      when 'periods.close' then public.current_member_role() in ('owner','admin')
      when 'settlements.reconcile' then public.current_member_role() in ('owner','admin','collector')
      when 'chargebacks.manage' then public.current_member_role() in ('owner','admin','collector')
      when 'policies.manage' then public.current_member_role() in ('owner','admin')
      when 'exports.create' then public.current_member_role() in ('owner','admin')
      when 'incidents.manage' then public.current_member_role() in ('owner','admin')
      else false end)
$$;

create table public.payment_settlements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  provider_key text not null,
  provider_settlement_id text not null,
  currency text not null,
  gross_amount numeric(18,4) not null check (gross_amount>=0),
  fee_amount numeric(18,4) not null default 0 check (fee_amount>=0),
  tax_amount numeric(18,4) not null default 0 check (tax_amount>=0),
  net_amount numeric(18,4) not null check (net_amount>=0),
  settled_at timestamptz not null,
  status text not null default 'imported'
    check (status in ('imported','review','reconciled','mismatch','reversed')),
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  reconciled_by uuid references public.profiles(id) on delete restrict,
  reconciled_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,provider_key,provider_settlement_id),
  check (net_amount=gross_amount-fee_amount-tax_amount)
);
create table public.payment_settlement_lines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  settlement_id uuid not null references public.payment_settlements(id) on delete cascade,
  payment_intent_id uuid references public.payment_intents(id) on delete restrict,
  provider_transaction_id text not null,
  gross_amount numeric(18,4) not null check (gross_amount>=0),
  fee_amount numeric(18,4) not null default 0 check (fee_amount>=0),
  tax_amount numeric(18,4) not null default 0 check (tax_amount>=0),
  net_amount numeric(18,4) not null check (net_amount>=0),
  currency text not null,
  match_status text not null default 'pending'
    check (match_status in ('pending','matched','missing_payment','amount_mismatch','ignored')),
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,provider_transaction_id),
  check (net_amount=gross_amount-fee_amount-tax_amount)
);
create table public.payment_financial_adjustments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  settlement_line_id uuid references public.payment_settlement_lines(id) on delete restrict,
  adjustment_type text not null check (adjustment_type in ('provider_fee','tax','fx_gain','fx_loss')),
  amount numeric(18,4) not null check (amount>0),
  currency text not null,
  created_at timestamptz not null default clock_timestamp(),
  unique nulls not distinct (settlement_line_id,adjustment_type)
);

create table public.accounting_periods (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  status text not null default 'open' check (status in ('open','closing','closed','reopened')),
  ledger_root_hash text check (ledger_root_hash is null or ledger_root_hash ~ '^[0-9a-f]{64}$'),
  closed_by uuid references public.profiles(id) on delete restrict,
  closed_at timestamptz,
  reopened_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,starts_on,ends_on),
  check (starts_on<=ends_on)
);
create table public.accounting_period_reopen_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period_id uuid not null references public.accounting_periods(id) on delete restrict,
  reason text not null check (length(trim(reason)) between 15 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid not null references public.profiles(id) on delete restrict,
  decided_by uuid references public.profiles(id) on delete restrict,
  decided_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);

create table public.chargeback_evidence (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  chargeback_id uuid not null references public.payment_chargebacks(id) on delete cascade,
  evidence_type text not null check (evidence_type in ('invoice','receipt','delivery','communication','identity','other')),
  object_path text not null check (object_path !~ '(^|/)\.\.(/|$)'),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  submitted_to_provider_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  unique (chargeback_id,sha256)
);
create table public.financial_policy_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 3 and 120),
  operation text not null check (operation in ('payment','refund','period_close','export','settlement','credit_adjustment')),
  role public.member_role,
  currency text,
  amount_limit numeric(18,4) check (amount_limit is null or amount_limit>0),
  allowed_weekdays smallint[] not null default array[1,2,3,4,5]
    check (allowed_weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  starts_at time not null default '00:00',
  ends_at time not null default '23:59:59',
  require_aal2 boolean not null default true,
  require_distinct_approver boolean not null default true,
  enabled boolean not null default true,
  version integer not null default 1 check (version>0),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,name,version)
);

create table public.provider_circuit_breakers (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  provider_key text not null,
  state text not null default 'closed' check (state in ('closed','open','half_open')),
  consecutive_failures integer not null default 0 check (consecutive_failures>=0),
  opened_at timestamptz,
  retry_after timestamptz,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  last_error_code text,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (organization_id,provider_key)
);
create table public.financial_synthetic_probes (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  provider_key text not null,
  probe_type text not null check (probe_type in ('health','intent_contract','webhook_contract','settlement_contract')),
  status text not null check (status in ('passed','failed','degraded')),
  latency_ms integer not null check (latency_ms>=0),
  error_code text,
  checked_at timestamptz not null default clock_timestamp()
);
create table public.provider_certification_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  provider_key text not null,
  environment text not null check (environment in ('sandbox','production')),
  status text not null check (status in ('passed','failed','partial')),
  checks jsonb not null check (jsonb_typeof(checks)='array'),
  artifact_sha256 text not null check (artifact_sha256 ~ '^[0-9a-f]{64}$'),
  executed_at timestamptz not null default clock_timestamp()
);

create table public.financial_incidents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  incident_type text not null check (incident_type in ('provider_outage','ledger_integrity','reconciliation_delay','credential_change','suspicious_session','quota_exceeded')),
  severity text not null check (severity in ('low','medium','high','critical')),
  status text not null default 'open' check (status in ('open','investigating','mitigated','closed')),
  summary text not null check (length(trim(summary)) between 10 and 500),
  timeline jsonb not null default '[]'::jsonb check (jsonb_typeof(timeline)='array'),
  assigned_to uuid references public.profiles(id) on delete set null,
  detected_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz
);
create table public.financial_authenticators (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('passkey','totp','recovery')),
  credential_id_hash text not null check (credential_id_hash ~ '^[0-9a-f]{64}$'),
  provider_reference text not null,
  display_name text not null check (length(trim(display_name)) between 3 and 80),
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (profile_id,credential_id_hash)
);
create table public.financial_session_risk_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  session_fingerprint_hash text not null check (session_fingerprint_hash ~ '^[0-9a-f]{64}$'),
  risk_score smallint not null check (risk_score between 0 and 100),
  decision text not null check (decision in ('allow','step_up','block')),
  reasons text[] not null default '{}',
  evaluated_at timestamptz not null default clock_timestamp()
);
create table public.organization_key_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  key_purpose text not null check (key_purpose in ('financial_evidence','exports','provider_tokens')),
  kms_key_reference text not null check (kms_key_reference !~* '(secret|token|private)'),
  version integer not null check (version>0),
  status text not null check (status in ('pending','active','retiring','retired')),
  activated_at timestamptz,
  retired_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,key_purpose,version)
);
create table public.provider_secret_rotations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  provider_key text not null,
  active_version text not null,
  previous_version text,
  overlap_ends_at timestamptz,
  status text not null check (status in ('staged','overlap','completed','failed')),
  updated_at timestamptz not null default clock_timestamp(),
  unique (organization_id,provider_key)
);

create table public.financial_evidence_exports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period_id uuid references public.accounting_periods(id) on delete restrict,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  artifact_path text,
  artifact_payload text,
  artifact_sha256 text check (artifact_sha256 is null or artifact_sha256 ~ '^[0-9a-f]{64}$'),
  signature_reference text,
  last_error text,
  locked_at timestamptz,
  locked_by text,
  attempts integer not null default 0 check (attempts>=0),
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz
);
create table public.erp_account_mappings (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  erp_key text not null,
  ledger_account_code text not null,
  external_account_code text not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (organization_id,erp_key,ledger_account_code)
);
create table public.financial_export_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  erp_key text not null,
  period_id uuid not null references public.accounting_periods(id) on delete restrict,
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  artifact_payload text,
  artifact_sha256 text check (artifact_sha256 is null or artifact_sha256 ~ '^[0-9a-f]{64}$'),
  last_error text,
  locked_at timestamptz,
  locked_by text,
  attempts integer not null default 0 check (attempts>=0),
  requested_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz
);
create table public.provider_payment_method_tokens (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  provider_key text not null,
  provider_token_reference text not null,
  display_label text not null,
  expires_on date,
  revoked_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,provider_key,provider_token_reference)
);
create table public.financial_archive_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  requested_from timestamptz not null,
  requested_to timestamptz not null,
  reason text not null check (length(trim(reason)) between 10 and 500),
  status text not null default 'queued' check (status in ('queued','processing','ready','expired','rejected')),
  result_count bigint,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz,
  check (requested_from<requested_to)
);
create table public.financial_query_plan_evidence (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations(id) on delete cascade,
  query_name text not null,
  plan_sha256 text not null check (plan_sha256 ~ '^[0-9a-f]{64}$'),
  execution_ms numeric(12,3) not null check (execution_ms>=0),
  rows_examined bigint not null check (rows_examined>=0),
  sequential_scan boolean not null,
  recorded_at timestamptz not null default clock_timestamp()
);

-- RLS uniforme: lectura aislada; las mutaciones pasan por RPC/servicio.
alter table public.payment_settlements enable row level security;
alter table public.payment_settlement_lines enable row level security;
alter table public.payment_financial_adjustments enable row level security;
alter table public.accounting_periods enable row level security;
alter table public.accounting_period_reopen_requests enable row level security;
alter table public.chargeback_evidence enable row level security;
alter table public.financial_policy_rules enable row level security;
alter table public.provider_circuit_breakers enable row level security;
alter table public.financial_synthetic_probes enable row level security;
alter table public.provider_certification_runs enable row level security;
alter table public.financial_incidents enable row level security;
alter table public.financial_authenticators enable row level security;
alter table public.financial_session_risk_events enable row level security;
alter table public.organization_key_versions enable row level security;
alter table public.provider_secret_rotations enable row level security;
alter table public.financial_evidence_exports enable row level security;
alter table public.erp_account_mappings enable row level security;
alter table public.financial_export_jobs enable row level security;
alter table public.provider_payment_method_tokens enable row level security;
alter table public.financial_archive_requests enable row level security;
alter table public.financial_query_plan_evidence enable row level security;

create policy payment_settlements_tenant_select on public.payment_settlements for select to authenticated using (organization_id=public.current_organization_id());
create policy payment_settlement_lines_tenant_select on public.payment_settlement_lines for select to authenticated using (organization_id=public.current_organization_id());
create policy payment_financial_adjustments_tenant_select on public.payment_financial_adjustments for select to authenticated using (organization_id=public.current_organization_id());
create policy accounting_periods_tenant_select on public.accounting_periods for select to authenticated using (organization_id=public.current_organization_id());
create policy accounting_period_reopen_requests_tenant_select on public.accounting_period_reopen_requests for select to authenticated using (organization_id=public.current_organization_id());
create policy chargeback_evidence_tenant_select on public.chargeback_evidence for select to authenticated using (organization_id=public.current_organization_id());
create policy financial_policy_rules_tenant_select on public.financial_policy_rules for select to authenticated using (organization_id=public.current_organization_id());
create policy provider_circuit_breakers_tenant_select on public.provider_circuit_breakers for select to authenticated using (organization_id=public.current_organization_id());
create policy financial_synthetic_probes_tenant_select on public.financial_synthetic_probes for select to authenticated using (organization_id=public.current_organization_id());
create policy provider_certification_runs_tenant_select on public.provider_certification_runs for select to authenticated using (organization_id=public.current_organization_id());
create policy financial_incidents_tenant_select on public.financial_incidents for select to authenticated using (organization_id=public.current_organization_id());
create policy financial_authenticators_tenant_select on public.financial_authenticators for select to authenticated using (organization_id=public.current_organization_id());
create policy financial_session_risk_events_tenant_select on public.financial_session_risk_events for select to authenticated using (organization_id=public.current_organization_id());
create policy organization_key_versions_tenant_select on public.organization_key_versions for select to authenticated using (organization_id=public.current_organization_id());
create policy provider_secret_rotations_tenant_select on public.provider_secret_rotations for select to authenticated using (organization_id=public.current_organization_id());
create policy financial_evidence_exports_tenant_select on public.financial_evidence_exports for select to authenticated using (organization_id=public.current_organization_id());
create policy erp_account_mappings_tenant_select on public.erp_account_mappings for select to authenticated using (organization_id=public.current_organization_id());
create policy financial_export_jobs_tenant_select on public.financial_export_jobs for select to authenticated using (organization_id=public.current_organization_id());
create policy provider_payment_method_tokens_tenant_select on public.provider_payment_method_tokens for select to authenticated using (organization_id=public.current_organization_id());
create policy financial_archive_requests_tenant_select on public.financial_archive_requests for select to authenticated using (organization_id=public.current_organization_id());
create policy financial_query_plan_evidence_tenant_select on public.financial_query_plan_evidence for select to authenticated using (organization_id=public.current_organization_id());

do $$ declare table_name text; begin
  foreach table_name in array array['payment_settlements','payment_settlement_lines',
    'payment_financial_adjustments','accounting_periods','accounting_period_reopen_requests',
    'chargeback_evidence','financial_policy_rules','provider_circuit_breakers',
    'financial_synthetic_probes','provider_certification_runs','financial_incidents',
    'financial_authenticators','financial_session_risk_events','organization_key_versions',
    'provider_secret_rotations','financial_evidence_exports','erp_account_mappings',
    'financial_export_jobs','provider_payment_method_tokens','financial_archive_requests',
    'financial_query_plan_evidence'] loop
    execute format('grant select on public.%I to authenticated',table_name);
    execute format('revoke insert,update,delete on public.%I from authenticated,anon',table_name);
  end loop;
end $$;

create index payment_settlements_queue_idx on public.payment_settlements
  (organization_id,status,settled_at desc);
create index settlement_lines_match_idx on public.payment_settlement_lines
  (organization_id,match_status,created_at desc);
create index accounting_periods_status_idx on public.accounting_periods
  (organization_id,status,ends_on desc);
create index chargeback_evidence_case_idx on public.chargeback_evidence
  (organization_id,chargeback_id,created_at desc);
create index financial_incidents_queue_idx on public.financial_incidents
  (organization_id,status,severity,detected_at desc);
create index synthetic_probes_timeline_idx on public.financial_synthetic_probes
  (organization_id,provider_key,checked_at desc);
create index session_risk_recent_idx on public.financial_session_risk_events
  (organization_id,profile_id,evaluated_at desc);
create index export_jobs_queue_idx on public.financial_export_jobs
  (status,created_at) where status='queued';

insert into public.accounting_periods (organization_id,starts_on,ends_on)
select organization.id,date_trunc('month',current_date)::date,
  (date_trunc('month',current_date)+interval '1 month'-interval '1 day')::date
from public.organizations organization on conflict do nothing;

create or replace function private.initialize_financial_production_controls()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.accounting_periods (organization_id,starts_on,ends_on)
  values (new.id,date_trunc('month',current_date)::date,
    (date_trunc('month',current_date)+interval '1 month'-interval '1 day')::date)
  on conflict do nothing;
  return new;
end $$;
create trigger organizations_initialize_financial_production
after insert on public.organizations for each row
execute function private.initialize_financial_production_controls();
revoke all on function private.initialize_financial_production_controls() from public,anon,authenticated;

create or replace function private.guard_closed_accounting_period()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if exists (select 1 from public.accounting_periods period where
    period.organization_id=new.organization_id and new.occurred_at::date between period.starts_on and period.ends_on
    and period.status='closed') then
    raise exception 'El periodo contable está cerrado.' using errcode='23514';
  end if;
  return new;
end $$;
create trigger ledger_transactions_guard_closed_period
before insert or update of occurred_at on public.ledger_transactions
for each row execute function private.guard_closed_accounting_period();
revoke all on function private.guard_closed_accounting_period() from public,anon,authenticated;

create or replace function private.post_financial_adjustment_to_ledger()
returns trigger language plpgsql security definer set search_path=public as $$
declare debit_code text; credit_code text; debit_id uuid; credit_id uuid; transaction_id uuid;
begin
  debit_code:=case new.adjustment_type when 'provider_fee' then '6100' when 'tax' then '6200'
    when 'fx_loss' then '7200' else '1100' end;
  credit_code:=case new.adjustment_type when 'fx_gain' then '7100' else '1100' end;
  insert into public.ledger_accounts (organization_id,code,name,account_type,currency)
  values (new.organization_id,debit_code,case debit_code when '6100' then 'Comisiones de pasarela'
    when '6200' then 'Impuestos de liquidación' when '7200' then 'Pérdida cambiaria' else 'Caja y bancos' end,
    case when debit_code='1100' then 'asset' else 'expense' end,new.currency)
  on conflict (organization_id,code,currency) do update set name=excluded.name returning id into debit_id;
  insert into public.ledger_accounts (organization_id,code,name,account_type,currency)
  values (new.organization_id,credit_code,case credit_code when '7100' then 'Ganancia cambiaria' else 'Caja y bancos' end,
    case when credit_code='7100' then 'income' else 'asset' end,new.currency)
  on conflict (organization_id,code,currency) do update set name=excluded.name returning id into credit_id;
  insert into public.ledger_transactions (organization_id,source_type,source_id,description,occurred_at)
  values (new.organization_id,'adjustment',new.id,'Ajuste de liquidación: '||new.adjustment_type,clock_timestamp())
  returning id into transaction_id;
  insert into public.ledger_entries (organization_id,transaction_id,account_id,direction,amount,currency)
  values (new.organization_id,transaction_id,debit_id,'debit',new.amount,new.currency),
    (new.organization_id,transaction_id,credit_id,'credit',new.amount,new.currency);
  return new;
end $$;
create trigger financial_adjustments_post_to_ledger after insert on public.payment_financial_adjustments
for each row execute function private.post_financial_adjustment_to_ledger();
revoke all on function private.post_financial_adjustment_to_ledger() from public,anon,authenticated;

create or replace function private.require_financial_step_up()
returns void language plpgsql security definer set search_path=public,private as $$
begin
  perform private.require_administrator_aal2();
  if exists (select 1 from public.financial_session_risk_events risk where
    risk.organization_id=public.current_organization_id() and risk.profile_id=public.current_profile_id()
    and risk.decision='block' and risk.evaluated_at>clock_timestamp()-interval '15 minutes') then
    raise exception 'La sesión financiera está bloqueada por riesgo.' using errcode='42501';
  end if;
end $$;
revoke all on function private.require_financial_step_up() from public,anon,authenticated;

create or replace function private.enforce_financial_operation_quota()
returns trigger language plpgsql security definer set search_path=public as $$
declare recent_count bigint; quota integer;
begin
  if tg_table_name='payment_refunds' then
    select count(*) into recent_count from public.payment_refunds where organization_id=new.organization_id
      and created_at>clock_timestamp()-interval '1 hour'; quota:=50;
  else
    select count(*) into recent_count from public.financial_approval_requests where organization_id=new.organization_id
      and created_at>clock_timestamp()-interval '1 hour'; quota:=100;
  end if;
  if recent_count>=quota then
    insert into public.financial_incidents (organization_id,incident_type,severity,summary)
    values (new.organization_id,'quota_exceeded','high','Se excedió la cuota horaria de operaciones financieras.');
    raise exception 'La cuota financiera temporal fue excedida.' using errcode='57014';
  end if;
  return new;
end $$;
create trigger financial_approvals_enforce_quota before insert on public.financial_approval_requests
for each row execute function private.enforce_financial_operation_quota();
create trigger payment_refunds_enforce_quota before insert on public.payment_refunds
for each row execute function private.enforce_financial_operation_quota();
revoke all on function private.enforce_financial_operation_quota() from public,anon,authenticated;

create or replace function public.request_payment_refund(
  requested_payment_id uuid,requested_amount numeric,requested_reason text
)
returns jsonb language plpgsql security definer set search_path=public as $$
declare current_org_id uuid:=public.current_organization_id();
  current_actor_id uuid:=auth.uid(); selected public.payments%rowtype; refund_id uuid; committed numeric;
begin
  if not public.current_member_has_permission('payments.refund') then
    raise exception 'El rol no puede solicitar devoluciones.' using errcode='42501'; end if;
  select * into selected from public.payments where id=requested_payment_id
    and organization_id=current_org_id for update;
  select coalesce(sum(amount),0) into committed from public.payment_refunds where
    organization_id=current_org_id and payment_id=requested_payment_id
    and status not in ('rejected','failed');
  if selected.id is null or requested_amount<=0 or committed+requested_amount>selected.amount
     or length(trim(coalesce(requested_reason,''))) not between 10 and 1000 then
    raise exception 'La devolución excede el saldo reembolsable o no es válida.'; end if;
  insert into public.payment_refunds (organization_id,payment_id,amount,currency,reason,requested_by)
  values (current_org_id,selected.id,requested_amount,selected.currency,trim(requested_reason),current_actor_id)
  returning id into refund_id;
  return jsonb_build_object('refundId',refund_id,'status','pending_approval',
    'remainingRefundable',selected.amount-committed-requested_amount);
end $$;

create or replace function public.close_accounting_period(requested_period_id uuid,requested_note text)
returns jsonb language plpgsql security definer set search_path=public,private as $$
declare period public.accounting_periods%rowtype; root_hash text;
  current_actor_id uuid:=auth.uid();
begin
  perform private.require_financial_step_up();
  if not public.current_member_has_permission('periods.close') or length(trim(coalesce(requested_note,'')))<10 then
    raise exception 'No se puede cerrar el periodo.' using errcode='42501'; end if;
  select * into period from public.accounting_periods where id=requested_period_id
    and organization_id=public.current_organization_id() for update;
  if period.id is null or period.status not in ('open','reopened') then raise exception 'Periodo no disponible.'; end if;
  if exists (select 1 from public.payment_reconciliation_exceptions where organization_id=period.organization_id
      and status in ('open','investigating')) or exists (select 1 from public.dead_letter_events
      where organization_id=period.organization_id and status='open') then
    raise exception 'Existen excepciones o eventos fallidos pendientes.'; end if;
  select encode(digest(coalesce(string_agg(concat_ws('|',transaction_id,account_id,direction,amount,currency),
    ',' order by transaction_id,account_id,direction),'empty'),'sha256'),'hex') into root_hash
  from public.ledger_entries where organization_id=period.organization_id
    and created_at::date between period.starts_on and period.ends_on;
  update public.accounting_periods set status='closed',ledger_root_hash=root_hash,
    closed_by=current_actor_id,closed_at=clock_timestamp() where id=period.id;
  insert into public.audit_events (organization_id,actor_id,entity_type,entity_id,action,metadata)
  values (period.organization_id,current_actor_id,'accounting_period',period.id,'closed',
    jsonb_build_object('note',trim(requested_note),'ledgerRootHash',root_hash));
  return jsonb_build_object('periodId',period.id,'status','closed','ledgerRootHash',root_hash);
end $$;

create or replace function public.request_accounting_period_reopen(requested_period_id uuid,requested_reason text)
returns uuid language plpgsql security definer set search_path=public as $$
declare request_id uuid;
  current_actor_id uuid:=auth.uid();
begin
  if not public.current_member_has_permission('periods.close') then raise exception 'Permiso insuficiente.' using errcode='42501'; end if;
  insert into public.accounting_period_reopen_requests (organization_id,period_id,reason,requested_by)
  select public.current_organization_id(),period.id,trim(requested_reason),current_actor_id
  from public.accounting_periods period where period.id=requested_period_id
    and period.organization_id=public.current_organization_id() and period.status='closed'
  returning id into request_id;
  if request_id is null then raise exception 'Periodo no disponible.'; end if;
  return request_id;
end $$;

create or replace function public.decide_accounting_period_reopen(requested_request_id uuid,requested_decision text)
returns void language plpgsql security definer set search_path=public,private as $$
declare selected public.accounting_period_reopen_requests%rowtype;
  current_actor_id uuid:=auth.uid();
begin
  perform private.require_financial_step_up();
  select * into selected from public.accounting_period_reopen_requests where id=requested_request_id
    and organization_id=public.current_organization_id() and status='pending' for update;
  if selected.id is null or selected.requested_by=current_actor_id or requested_decision not in ('approve','reject') then
    raise exception 'La decisión de reapertura no es válida.' using errcode='42501'; end if;
  update public.accounting_period_reopen_requests set status=case when requested_decision='approve' then 'approved' else 'rejected' end,
    decided_by=current_actor_id,decided_at=clock_timestamp() where id=selected.id;
  if requested_decision='approve' then update public.accounting_periods set status='reopened',reopened_at=clock_timestamp()
    where id=selected.period_id; end if;
end $$;

create or replace function public.configure_financial_policy(requested_policy jsonb)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare policy_id uuid;
  current_actor_id uuid:=auth.uid();
begin
  perform private.require_financial_step_up();
  if not public.current_member_has_permission('policies.manage') or jsonb_typeof(requested_policy)<>'object' then
    raise exception 'Política inválida.' using errcode='42501'; end if;
  insert into public.financial_policy_rules (organization_id,name,operation,role,currency,amount_limit,
    allowed_weekdays,starts_at,ends_at,require_aal2,require_distinct_approver,created_by)
  values (public.current_organization_id(),requested_policy->>'name',requested_policy->>'operation',
    nullif(requested_policy->>'role','')::public.member_role,nullif(requested_policy->>'currency',''),
    nullif(requested_policy->>'amountLimit','')::numeric,
    coalesce((select array_agg(value::smallint) from jsonb_array_elements_text(requested_policy->'allowedWeekdays') value),array[1,2,3,4,5]::smallint[]),
    coalesce(nullif(requested_policy->>'startsAt','')::time,'00:00'),
    coalesce(nullif(requested_policy->>'endsAt','')::time,'23:59:59'),
    coalesce((requested_policy->>'requireAal2')::boolean,true),
    coalesce((requested_policy->>'requireDistinctApprover')::boolean,true),current_actor_id)
  returning id into policy_id;
  return policy_id;
end $$;

create or replace function public.ingest_payment_settlement(requested_organization_id uuid,requested_payload jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare selected_settlement_id uuid; line jsonb;
begin
  if auth.role()<>'service_role' or jsonb_typeof(requested_payload->'lines')<>'array' then
    raise exception 'Liquidación de servicio inválida.' using errcode='42501'; end if;
  if exists (select 1 from jsonb_array_elements(requested_payload->'lines') item
      where item->>'currency' is distinct from requested_payload->>'currency')
     or (select coalesce(sum((item->>'grossAmount')::numeric),0)
         from jsonb_array_elements(requested_payload->'lines') item)
        is distinct from (requested_payload->>'grossAmount')::numeric
     or (select coalesce(sum(coalesce((item->>'feeAmount')::numeric,0)),0)
         from jsonb_array_elements(requested_payload->'lines') item)
        is distinct from coalesce((requested_payload->>'feeAmount')::numeric,0)
     or (select coalesce(sum(coalesce((item->>'taxAmount')::numeric,0)),0)
         from jsonb_array_elements(requested_payload->'lines') item)
        is distinct from coalesce((requested_payload->>'taxAmount')::numeric,0)
     or (select coalesce(sum((item->>'netAmount')::numeric),0)
         from jsonb_array_elements(requested_payload->'lines') item)
        is distinct from (requested_payload->>'netAmount')::numeric then
    raise exception 'La liquidación no cuadra con sus movimientos.'; end if;
  insert into public.payment_settlements (organization_id,provider_key,provider_settlement_id,currency,
    gross_amount,fee_amount,tax_amount,net_amount,settled_at,payload_sha256)
  values (requested_organization_id,requested_payload->>'providerKey',requested_payload->>'settlementId',
    requested_payload->>'currency',(requested_payload->>'grossAmount')::numeric,
    coalesce((requested_payload->>'feeAmount')::numeric,0),coalesce((requested_payload->>'taxAmount')::numeric,0),
    (requested_payload->>'netAmount')::numeric,(requested_payload->>'settledAt')::timestamptz,
    encode(digest(requested_payload::text,'sha256'),'hex'))
  on conflict (organization_id,provider_key,provider_settlement_id) do update set
    payload_sha256=excluded.payload_sha256 returning id into selected_settlement_id;
  for line in select * from jsonb_array_elements(requested_payload->'lines') loop
    insert into public.payment_settlement_lines (organization_id,settlement_id,payment_intent_id,
      provider_transaction_id,gross_amount,fee_amount,tax_amount,net_amount,currency,match_status)
    select requested_organization_id,selected_settlement_id,intent.id,line->>'transactionId',
      (line->>'grossAmount')::numeric,coalesce((line->>'feeAmount')::numeric,0),
      coalesce((line->>'taxAmount')::numeric,0),(line->>'netAmount')::numeric,line->>'currency',
      case when intent.id is null then 'missing_payment'
        when intent.amount<>(line->>'grossAmount')::numeric then 'amount_mismatch' else 'matched' end
    from (select
      (select candidate.id from public.payment_intents candidate where
        candidate.organization_id=requested_organization_id
        and candidate.provider_intent_id=line->>'providerIntentId' limit 1) id,
      (select candidate.amount from public.payment_intents candidate where
        candidate.organization_id=requested_organization_id
        and candidate.provider_intent_id=line->>'providerIntentId' limit 1) amount) intent
    on conflict (organization_id,provider_transaction_id) do nothing;
  end loop;
  update public.payment_settlements settlement set status=case when exists (
    select 1 from public.payment_settlement_lines settlement_line
    where settlement_line.settlement_id=selected_settlement_id
      and settlement_line.match_status<>'matched') then 'review' else 'imported' end
  where settlement.id=selected_settlement_id;
  return selected_settlement_id;
end $$;

create or replace function public.reconcile_payment_settlement(requested_settlement_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare settlement public.payment_settlements%rowtype; inserted_adjustments integer;
  current_actor_id uuid:=auth.uid();
begin
  if not public.current_member_has_permission('settlements.reconcile') then raise exception 'Permiso insuficiente.' using errcode='42501'; end if;
  select * into settlement from public.payment_settlements where id=requested_settlement_id
    and organization_id=public.current_organization_id() for update;
  if settlement.id is null or exists (select 1 from public.payment_settlement_lines where settlement_id=settlement.id
      and match_status<>'matched') then raise exception 'La liquidación contiene diferencias.'; end if;
  insert into public.payment_financial_adjustments (organization_id,settlement_line_id,adjustment_type,amount,currency)
  select organization_id,id,'provider_fee',fee_amount,currency from public.payment_settlement_lines
  where settlement_id=settlement.id and fee_amount>0 on conflict do nothing;
  get diagnostics inserted_adjustments=row_count;
  insert into public.payment_financial_adjustments (organization_id,settlement_line_id,adjustment_type,amount,currency)
  select organization_id,id,'tax',tax_amount,currency from public.payment_settlement_lines
  where settlement_id=settlement.id and tax_amount>0 on conflict do nothing;
  update public.payment_settlements set status='reconciled',reconciled_by=current_actor_id,reconciled_at=clock_timestamp()
  where id=settlement.id;
  return jsonb_build_object('settlementId',settlement.id,'status','reconciled','adjustments',inserted_adjustments);
end $$;

create or replace function public.record_payment_provider_outcome(requested_organization_id uuid,
  requested_provider_key text,requested_success boolean,requested_error_code text default null)
returns text language plpgsql security definer set search_path=public as $$
declare next_state text;
begin
  if auth.role()<>'service_role' then raise exception 'Solo servicio.' using errcode='42501'; end if;
  insert into public.provider_circuit_breakers (organization_id,provider_key,state,consecutive_failures,
    last_success_at,last_failure_at,last_error_code)
  values (requested_organization_id,requested_provider_key,
    case when requested_success then 'closed' else 'closed' end,case when requested_success then 0 else 1 end,
    case when requested_success then clock_timestamp() end,case when not requested_success then clock_timestamp() end,
    requested_error_code)
  on conflict (organization_id,provider_key) do update set
    consecutive_failures=case when requested_success then 0 else provider_circuit_breakers.consecutive_failures+1 end,
    state=case when requested_success then 'closed'
      when provider_circuit_breakers.consecutive_failures+1>=3 then 'open' else provider_circuit_breakers.state end,
    opened_at=case when not requested_success and provider_circuit_breakers.consecutive_failures+1>=3
      then clock_timestamp() else provider_circuit_breakers.opened_at end,
    retry_after=case when not requested_success and provider_circuit_breakers.consecutive_failures+1>=3
      then clock_timestamp()+interval '5 minutes' else provider_circuit_breakers.retry_after end,
    last_success_at=case when requested_success then clock_timestamp() else provider_circuit_breakers.last_success_at end,
    last_failure_at=case when not requested_success then clock_timestamp() else provider_circuit_breakers.last_failure_at end,
    last_error_code=requested_error_code,updated_at=clock_timestamp()
  returning state into next_state;
  if next_state='open' and not exists (select 1 from public.financial_incidents incident
      where incident.organization_id=requested_organization_id and incident.incident_type='provider_outage'
        and incident.status in ('open','investigating')
        and incident.summary='Circuit breaker abierto para '||requested_provider_key) then
    insert into public.financial_incidents (organization_id,incident_type,severity,summary)
    values (requested_organization_id,'provider_outage','high','Circuit breaker abierto para '||requested_provider_key); end if;
  return next_state;
end $$;

create or replace function public.assert_payment_provider_available(requested_provider_key text)
returns void language plpgsql stable security definer set search_path=public as $$
declare circuit public.provider_circuit_breakers%rowtype;
begin
  select * into circuit from public.provider_circuit_breakers where
    organization_id=public.current_organization_id() and provider_key=requested_provider_key;
  if circuit.state='open' and circuit.retry_after>clock_timestamp() then
    raise exception 'La pasarela está temporalmente protegida por circuit breaker.' using errcode='57014'; end if;
end $$;

create or replace function public.record_financial_probe(requested_organization_id uuid,requested_provider_key text,
  requested_probe_type text,requested_status text,requested_latency_ms integer,requested_error_code text default null)
returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.role()<>'service_role' then raise exception 'Solo servicio.' using errcode='42501'; end if;
  insert into public.financial_synthetic_probes (organization_id,provider_key,probe_type,status,latency_ms,error_code)
  values (requested_organization_id,requested_provider_key,requested_probe_type,requested_status,requested_latency_ms,requested_error_code);
end $$;

create or replace function public.request_financial_export(requested_period_id uuid,requested_erp_key text)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare job_id uuid;
  current_actor_id uuid:=auth.uid();
begin
  perform private.require_financial_step_up();
  if not public.current_member_has_permission('exports.create') then raise exception 'Permiso insuficiente.' using errcode='42501'; end if;
  insert into public.financial_export_jobs (organization_id,erp_key,period_id,requested_by)
  select public.current_organization_id(),requested_erp_key,period.id,current_actor_id
  from public.accounting_periods period where period.id=requested_period_id
    and period.organization_id=public.current_organization_id() and period.status='closed'
  returning id into job_id;
  if job_id is null then raise exception 'Solo se exportan periodos cerrados.'; end if;
  return job_id;
end $$;

create or replace function public.claim_financial_export_jobs(batch_size integer default 10)
returns jsonb language plpgsql security definer set search_path=public as $$
declare jobs jsonb;
begin
  if auth.role()<>'service_role' or batch_size not between 1 and 50 then raise exception 'Solo servicio.' using errcode='42501'; end if;
  with selected as (select id from public.financial_export_jobs where status='queued'
      or (status='processing' and locked_at<clock_timestamp()-interval '15 minutes')
    order by created_at for update skip locked limit batch_size), updated as (
    update public.financial_export_jobs job set status='processing',locked_at=clock_timestamp(),
      locked_by='postgres:'||pg_backend_pid(),attempts=job.attempts+1 from selected
    where job.id=selected.id returning job.*)
  select coalesce(jsonb_agg(to_jsonb(updated)),'[]'::jsonb) into jobs from updated;
  return jobs;
end $$;

create or replace function public.complete_financial_export_job(requested_job_id uuid,requested_payload text,
  requested_sha256 text,requested_error text default null)
returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.role()<>'service_role' then raise exception 'Solo servicio.' using errcode='42501'; end if;
  update public.financial_export_jobs set status=case when requested_error is null then 'completed' else 'failed' end,
    artifact_payload=case when requested_error is null then requested_payload end,
    artifact_sha256=case when requested_error is null then requested_sha256 end,last_error=requested_error,
    completed_at=clock_timestamp(),locked_at=null,locked_by=null
    where id=requested_job_id and status='processing';
end $$;

create or replace function public.request_financial_evidence_export(requested_period_id uuid)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare export_id uuid;
  current_actor_id uuid:=auth.uid();
begin
  perform private.require_financial_step_up();
  if not public.current_member_has_permission('audit.verify') then
    raise exception 'Permiso insuficiente.' using errcode='42501'; end if;
  insert into public.financial_evidence_exports (organization_id,period_id,requested_by)
  select public.current_organization_id(),period.id,current_actor_id from public.accounting_periods period
  where period.id=requested_period_id and period.organization_id=public.current_organization_id()
    and period.status='closed' returning id into export_id;
  if export_id is null then raise exception 'La evidencia requiere un periodo cerrado.'; end if;
  return export_id;
end $$;

create or replace function public.claim_financial_evidence_exports(batch_size integer default 5)
returns jsonb language plpgsql security definer set search_path=public as $$
declare exports jsonb;
begin
  if auth.role()<>'service_role' or batch_size not between 1 and 20 then
    raise exception 'Solo servicio.' using errcode='42501'; end if;
  with selected as (select id from public.financial_evidence_exports where status='queued'
      or (status='processing' and locked_at<clock_timestamp()-interval '15 minutes')
    order by created_at for update skip locked limit batch_size), updated as (
    update public.financial_evidence_exports export set status='processing',locked_at=clock_timestamp(),
      locked_by='postgres:'||pg_backend_pid(),attempts=export.attempts+1 from selected
    where export.id=selected.id returning export.*)
  select coalesce(jsonb_agg(to_jsonb(updated)),'[]'::jsonb) into exports from updated;
  return exports;
end $$;

create or replace function public.complete_financial_evidence_export(requested_export_id uuid,
  requested_payload text,requested_sha256 text,requested_signature_reference text,
  requested_error text default null)
returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.role()<>'service_role' then raise exception 'Solo servicio.' using errcode='42501'; end if;
  update public.financial_evidence_exports set
    status=case when requested_error is null then 'completed' else 'failed' end,
    artifact_path=case when requested_error is null then 'evidence/'||id||'.json' end,
    artifact_payload=case when requested_error is null then requested_payload end,
    artifact_sha256=case when requested_error is null then requested_sha256 end,
    signature_reference=case when requested_error is null then requested_signature_reference end,
    last_error=requested_error,
    completed_at=clock_timestamp(),locked_at=null,locked_by=null
    where id=requested_export_id and status='processing';
end $$;

create or replace function public.register_financial_authenticator(requested_provider text,
  requested_credential_id_hash text,requested_display_name text)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare authenticator_id uuid;
  current_actor_id uuid:=auth.uid();
begin
  perform private.require_financial_step_up();
  if requested_credential_id_hash!~'^[0-9a-f]{64}$' or length(trim(requested_display_name)) not between 3 and 80 then
    raise exception 'Referencia de autenticador inválida.'; end if;
  insert into public.financial_authenticators (organization_id,profile_id,kind,provider_reference,
    credential_id_hash,display_name,last_used_at)
  values (public.current_organization_id(),current_actor_id,'passkey',requested_provider,
    requested_credential_id_hash,trim(requested_display_name),clock_timestamp())
  on conflict (profile_id,credential_id_hash) do update set display_name=excluded.display_name,
    last_used_at=clock_timestamp() returning id into authenticator_id;
  return authenticator_id;
end $$;

create or replace function public.record_financial_session_risk(requested_organization_id uuid,
  requested_profile_id uuid,requested_fingerprint_hash text,requested_score integer,
  requested_decision text,requested_reasons text[])
returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.role()<>'service_role' or requested_fingerprint_hash!~'^[0-9a-f]{64}$'
     or requested_score not between 0 and 100
     or requested_decision not in ('allow','step_up','block') then
    raise exception 'Evaluación de riesgo inválida.' using errcode='42501'; end if;
  insert into public.financial_session_risk_events (organization_id,profile_id,
    session_fingerprint_hash,risk_score,decision,reasons)
  select requested_organization_id,profile.id,requested_fingerprint_hash,requested_score,
    requested_decision,coalesce(requested_reasons,'{}') from public.profiles profile
  where profile.id=requested_profile_id and profile.organization_id=requested_organization_id;
  if not found then raise exception 'Perfil de riesgo fuera de organización.'; end if;
end $$;

create or replace function public.configure_organization_key_version(requested_purpose text,
  requested_kms_reference text,requested_version integer)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare version_id uuid;
begin
  perform private.require_financial_step_up();
  if public.current_member_role() not in ('owner','admin') then raise exception 'Permiso insuficiente.' using errcode='42501'; end if;
  update public.organization_key_versions set status='retiring'
  where organization_id=public.current_organization_id() and key_purpose=requested_purpose and status='active';
  insert into public.organization_key_versions (organization_id,key_purpose,kms_key_reference,version,status,activated_at)
  values (public.current_organization_id(),requested_purpose,requested_kms_reference,requested_version,'active',clock_timestamp())
  returning id into version_id;
  return version_id;
end $$;

create or replace function public.record_provider_secret_rotation(requested_organization_id uuid,
  requested_provider_key text,requested_active_version text,requested_previous_version text,
  requested_overlap_ends_at timestamptz,requested_status text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if auth.role()<>'service_role' then raise exception 'Solo servicio.' using errcode='42501'; end if;
  insert into public.provider_secret_rotations (organization_id,provider_key,active_version,
    previous_version,overlap_ends_at,status) values (requested_organization_id,requested_provider_key,
    requested_active_version,requested_previous_version,requested_overlap_ends_at,requested_status)
  on conflict (organization_id,provider_key) do update set active_version=excluded.active_version,
    previous_version=excluded.previous_version,overlap_ends_at=excluded.overlap_ends_at,
    status=excluded.status,updated_at=clock_timestamp();
end $$;

create or replace function public.store_provider_payment_method_token(requested_organization_id uuid,
  requested_client_id uuid,requested_provider_key text,requested_token_reference text,
  requested_display_label text,requested_expires_on date default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare token_id uuid;
begin
  if auth.role()<>'service_role' or requested_token_reference~*'(pan|cvv|secret|bearer)'
     or length(requested_display_label) not between 3 and 80 then
    raise exception 'Token de proveedor inválido.' using errcode='42501'; end if;
  insert into public.provider_payment_method_tokens (organization_id,client_id,provider_key,
    provider_token_reference,display_label,expires_on)
  select requested_organization_id,client.id,requested_provider_key,requested_token_reference,
    requested_display_label,requested_expires_on from public.clients client
  where client.id=requested_client_id and client.organization_id=requested_organization_id
  returning id into token_id;
  if token_id is null then raise exception 'Cliente fuera de organización.'; end if;
  return token_id;
end $$;

create or replace function public.submit_chargeback_evidence(requested_chargeback_id uuid,
  requested_type text,requested_object_path text,requested_sha256 text)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare evidence_id uuid;
  current_actor_id uuid:=auth.uid();
begin
  perform private.require_financial_step_up();
  if not public.current_member_has_permission('chargebacks.manage') then raise exception 'Permiso insuficiente.' using errcode='42501'; end if;
  insert into public.chargeback_evidence (organization_id,chargeback_id,evidence_type,
    object_path,sha256,created_by)
  select public.current_organization_id(),chargeback.id,requested_type,requested_object_path,
    requested_sha256,current_actor_id from public.payment_chargebacks chargeback
  where chargeback.id=requested_chargeback_id and chargeback.organization_id=public.current_organization_id()
    and chargeback.status in ('opened','evidence_due') returning id into evidence_id;
  if evidence_id is null then raise exception 'Contracargo no disponible.'; end if;
  return evidence_id;
end $$;

create or replace function public.resolve_financial_incident(requested_incident_id uuid,
  requested_note text)
returns void language plpgsql security definer set search_path=public,private as $$
declare
  current_actor_id uuid:=auth.uid();
begin
  perform private.require_financial_step_up();
  if not public.current_member_has_permission('incidents.manage') or length(trim(requested_note))<10 then
    raise exception 'Resolución inválida.' using errcode='42501'; end if;
  update public.financial_incidents set status='closed',resolved_at=clock_timestamp(),
    assigned_to=current_actor_id,timeline=timeline||jsonb_build_array(jsonb_build_object(
      'at',clock_timestamp(),'actorId',current_actor_id,'event','resolved','note',trim(requested_note)))
  where id=requested_incident_id and organization_id=public.current_organization_id() and status<>'closed';
  if not found then raise exception 'Incidente no disponible.'; end if;
end $$;

create or replace function public.configure_erp_account_mapping(requested_erp_key text,
  requested_ledger_account_code text,requested_external_account_code text)
returns void language plpgsql security definer set search_path=public,private as $$
begin
  perform private.require_financial_step_up();
  if not public.current_member_has_permission('exports.create') then raise exception 'Permiso insuficiente.' using errcode='42501'; end if;
  insert into public.erp_account_mappings (organization_id,erp_key,ledger_account_code,external_account_code)
  values (public.current_organization_id(),trim(requested_erp_key),trim(requested_ledger_account_code),
    trim(requested_external_account_code)) on conflict (organization_id,erp_key,ledger_account_code)
  do update set external_account_code=excluded.external_account_code,updated_at=clock_timestamp();
end $$;

create or replace function public.maintain_financial_event_partitions(years_ahead integer default 2)
returns integer language plpgsql security definer set search_path=public as $$
declare target_year integer; created_count integer:=0; partition_name text;
begin
  if auth.role()<>'service_role' or years_ahead not between 1 and 5 then raise exception 'Solo servicio.' using errcode='42501'; end if;
  for target_year in extract(year from current_date)::integer..extract(year from current_date)::integer+years_ahead loop
    partition_name:='payment_provider_events_archive_'||target_year;
    if to_regclass('public.'||partition_name) is null then
      execute format('create table public.%I partition of public.payment_provider_events_archive for values from (%L) to (%L)',
        partition_name,(target_year||'-01-01')::date,((target_year+1)||'-01-01')::date);
      execute format('revoke all on public.%I from anon,authenticated',partition_name);
      created_count:=created_count+1;
    end if;
  end loop;
  return created_count;
end $$;

create or replace function public.request_financial_archive(requested_from timestamptz,
  requested_to timestamptz,requested_reason text)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare request_id uuid;
  current_actor_id uuid:=auth.uid();
begin
  perform private.require_financial_step_up();
  if not public.current_member_has_permission('audit.verify') then raise exception 'Permiso insuficiente.' using errcode='42501'; end if;
  insert into public.financial_archive_requests (organization_id,requested_from,requested_to,reason,requested_by)
  values (public.current_organization_id(),requested_from,requested_to,trim(requested_reason),current_actor_id)
  returning id into request_id;
  return request_id;
end $$;

create or replace function public.process_financial_archive_requests(batch_size integer default 20)
returns integer language plpgsql security definer set search_path=public as $$
declare processed integer;
begin
  if auth.role()<>'service_role' or batch_size not between 1 and 100 then raise exception 'Solo servicio.' using errcode='42501'; end if;
  with selected as (select id from public.financial_archive_requests where status='queued'
    order by created_at for update skip locked limit batch_size), updated as (
    update public.financial_archive_requests request set status='ready',
      result_count=(select count(*) from public.payment_provider_events_archive event
        where event.organization_id=request.organization_id and event.received_at>=request.requested_from
          and event.received_at<request.requested_to),expires_at=clock_timestamp()+interval '24 hours'
    from selected where request.id=selected.id returning request.id)
  select count(*) into processed from updated;
  return processed;
end $$;

create or replace function public.read_financial_archive(requested_request_id uuid)
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce(jsonb_agg(jsonb_build_object('providerKey',event.provider_key,
    'providerEventId',event.provider_event_id,'eventType',event.event_type,
    'payloadSha256',event.payload_sha256,'receivedAt',event.received_at)
    order by event.received_at desc),'[]'::jsonb)
  from public.financial_archive_requests request
  join public.payment_provider_events_archive event on event.organization_id=request.organization_id
    and event.received_at>=request.requested_from and event.received_at<request.requested_to
  where request.id=requested_request_id and request.organization_id=public.current_organization_id()
    and request.status='ready' and request.expires_at>clock_timestamp()
$$;

create or replace function public.financial_operations_console()
returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object(
    'computedAt',clock_timestamp(),
    'settlements',coalesce((select jsonb_agg(jsonb_build_object('id',id,'providerKey',provider_key,
      'reference',provider_settlement_id,'currency',currency,'grossAmount',gross_amount,'feeAmount',fee_amount,
      'taxAmount',tax_amount,'netAmount',net_amount,'status',status,'settledAt',settled_at) order by settled_at desc)
      from (select * from public.payment_settlements where organization_id=public.current_organization_id()
        order by settled_at desc limit 20) settlement),'[]'::jsonb),
    'periods',coalesce((select jsonb_agg(jsonb_build_object('id',id,'startsOn',starts_on,'endsOn',ends_on,
      'status',status,'ledgerRootHash',ledger_root_hash) order by starts_on desc)
      from public.accounting_periods where organization_id=public.current_organization_id()),'[]'::jsonb),
    'chargebacks',coalesce((select jsonb_agg(jsonb_build_object('id',chargeback.id,'providerCaseId',provider_case_id,
      'amount',amount,'currency',currency,'status',status,'evidenceDueAt',evidence_due_at,
      'evidenceCount',(select count(*) from public.chargeback_evidence evidence where evidence.chargeback_id=chargeback.id))
      order by chargeback.created_at desc) from public.payment_chargebacks chargeback
      where organization_id=public.current_organization_id()),'[]'::jsonb),
    'incidents',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',incident_type,'severity',severity,
      'status',status,'summary',summary,'detectedAt',detected_at) order by detected_at desc)
      from (select * from public.financial_incidents where organization_id=public.current_organization_id()
        order by detected_at desc limit 20) incident),'[]'::jsonb),
    'providers',coalesce((select jsonb_agg(jsonb_build_object('providerKey',provider_key,'state',state,
      'consecutiveFailures',consecutive_failures,'retryAfter',retry_after,'lastSuccessAt',last_success_at,
      'lastFailureAt',last_failure_at)) from public.provider_circuit_breakers
      where organization_id=public.current_organization_id()),'[]'::jsonb),
    'exports',coalesce((select jsonb_agg(jsonb_build_object('id',id,'erpKey',erp_key,'status',status,
      'sha256',artifact_sha256,'createdAt',created_at) order by created_at desc)
      from (select * from public.financial_export_jobs where organization_id=public.current_organization_id()
        order by created_at desc limit 20) export),'[]'::jsonb),
    'evidenceExports',coalesce((select jsonb_agg(jsonb_build_object('id',id,'periodId',period_id,
      'status',status,'sha256',artifact_sha256,'signatureReference',signature_reference,
      'lastError',last_error,'createdAt',created_at) order by created_at desc)
      from (select * from public.financial_evidence_exports
        where organization_id=public.current_organization_id()
        order by created_at desc limit 20) evidence_export),'[]'::jsonb),
    'policies',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'operation',operation,
      'role',role,'currency',currency,'amountLimit',amount_limit,'requireAal2',require_aal2,'enabled',enabled)
      order by name) from public.financial_policy_rules where organization_id=public.current_organization_id()
      and enabled),'[]'::jsonb)
  )
$$;

create or replace function public.explain_financial_block(requested_operation text,requested_amount numeric,
  requested_currency text)
returns jsonb language sql stable security definer set search_path=public as $$
  select coalesce((select jsonb_build_object('allowed',false,'policyId',policy.id,'policyName',policy.name,
    'reason',case when policy.amount_limit is not null and requested_amount>policy.amount_limit
      then 'El importe supera el límite del rol.' when extract(dow from clock_timestamp())::smallint<>all(policy.allowed_weekdays)
      then 'La operación está fuera de los días permitidos.' else 'La operación está fuera del horario permitido.' end)
    from public.financial_policy_rules policy where policy.organization_id=public.current_organization_id()
      and policy.operation=requested_operation and policy.enabled
      and (policy.role is null or policy.role=public.current_member_role())
      and (policy.currency is null or policy.currency=requested_currency)
      and ((policy.amount_limit is not null and requested_amount>policy.amount_limit)
        or extract(dow from clock_timestamp())::smallint<>all(policy.allowed_weekdays)
        or localtime not between policy.starts_at and policy.ends_at) limit 1),
    jsonb_build_object('allowed',true,'reason','La operación cumple las políticas vigentes.'))
$$;

revoke all on function public.close_accounting_period(uuid,text),public.request_accounting_period_reopen(uuid,text),
  public.decide_accounting_period_reopen(uuid,text),public.configure_financial_policy(jsonb),
  public.reconcile_payment_settlement(uuid),public.request_financial_export(uuid,text),
  public.request_financial_evidence_export(uuid),
  public.register_financial_authenticator(text,text,text),public.configure_organization_key_version(text,text,integer),
  public.submit_chargeback_evidence(uuid,text,text,text),public.resolve_financial_incident(uuid,text),
  public.configure_erp_account_mapping(text,text,text),
  public.financial_operations_console(),public.explain_financial_block(text,numeric,text),
  public.assert_payment_provider_available(text),public.request_financial_archive(timestamptz,timestamptz,text),
  public.read_financial_archive(uuid) from public,anon;
grant execute on function public.close_accounting_period(uuid,text),public.request_accounting_period_reopen(uuid,text),
  public.decide_accounting_period_reopen(uuid,text),public.configure_financial_policy(jsonb),
  public.reconcile_payment_settlement(uuid),public.request_financial_export(uuid,text),
  public.request_financial_evidence_export(uuid),
  public.register_financial_authenticator(text,text,text),public.configure_organization_key_version(text,text,integer),
  public.submit_chargeback_evidence(uuid,text,text,text),public.resolve_financial_incident(uuid,text),
  public.configure_erp_account_mapping(text,text,text),
  public.financial_operations_console(),public.explain_financial_block(text,numeric,text),
  public.assert_payment_provider_available(text),public.request_financial_archive(timestamptz,timestamptz,text),
  public.read_financial_archive(uuid) to authenticated;

revoke all on function public.ingest_payment_settlement(uuid,jsonb),
  public.record_payment_provider_outcome(uuid,text,boolean,text),
  public.record_financial_probe(uuid,text,text,text,integer,text),
  public.claim_financial_export_jobs(integer),public.complete_financial_export_job(uuid,text,text,text),
  public.claim_financial_evidence_exports(integer),public.complete_financial_evidence_export(uuid,text,text,text,text),
  public.record_financial_session_risk(uuid,uuid,text,integer,text,text[]),
  public.record_provider_secret_rotation(uuid,text,text,text,timestamptz,text),
  public.store_provider_payment_method_token(uuid,uuid,text,text,text,date),
  public.maintain_financial_event_partitions(integer),public.process_financial_archive_requests(integer)
  from public,anon,authenticated;
grant execute on function public.ingest_payment_settlement(uuid,jsonb),
  public.record_payment_provider_outcome(uuid,text,boolean,text),
  public.record_financial_probe(uuid,text,text,text,integer,text),
  public.claim_financial_export_jobs(integer),public.complete_financial_export_job(uuid,text,text,text),
  public.claim_financial_evidence_exports(integer),public.complete_financial_evidence_export(uuid,text,text,text,text),
  public.record_financial_session_risk(uuid,uuid,text,integer,text,text[]),
  public.record_provider_secret_rotation(uuid,text,text,text,timestamptz,text),
  public.store_provider_payment_method_token(uuid,uuid,text,text,text,date),
  public.maintain_financial_event_partitions(integer),public.process_financial_archive_requests(integer)
  to service_role;

insert into public.feature_flags (organization_id,key,enabled) values
  (null,'financial_settlements_v1',false),(null,'financial_period_close_v1',false),
  (null,'financial_provider_circuit_v1',false),(null,'financial_erp_exports_v1',false),
  (null,'financial_passkeys_v1',false),(null,'financial_tokenization_v1',false)
on conflict (organization_id,key) do nothing;
