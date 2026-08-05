-- migration-mode: expand
-- description: Bandeja unificada, experimentos de cobranza, controles de plataforma, portal y automatización autoritativa.

create table public.operational_work_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  source_type text not null check (source_type in (
    'collection','dispute','approval','reconciliation','incident','chargeback','privacy','integration','manual'
  )),
  source_key text not null,
  title text not null check (length(trim(title)) between 3 and 180),
  detail text not null default '' check (length(detail) <= 2000),
  priority text not null default 'medium' check (priority in ('low','medium','high','critical')),
  status text not null default 'open' check (status in ('open','in_progress','blocked','completed','dismissed')),
  assigned_to uuid references public.profiles(id) on delete set null,
  sla_due_at timestamptz,
  completed_at timestamptz,
  outcome text check (outcome is null or length(outcome) <= 1000),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (organization_id,source_type,source_key)
);

create table public.saved_workspace_views (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  owner_id uuid not null,
  name text not null check (length(trim(name)) between 2 and 80),
  capability text not null check (capability in ('portfolio','clients','operations','analytics','commercial')),
  query jsonb not null check (jsonb_typeof(query)='object'),
  shared boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (organization_id,owner_id,name),
  foreign key (owner_id,organization_id) references public.profiles(id,organization_id) on delete cascade
);

create table public.scheduled_operational_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 3 and 120),
  report_type text not null check (report_type in ('portfolio','collections','financial','risk','compliance')),
  recurrence text not null check (recurrence in ('daily','weekly','monthly')),
  delivery_reference text not null check (length(trim(delivery_reference)) between 3 and 180),
  status text not null default 'active' check (status in ('active','paused','failed')),
  next_run_at timestamptz not null,
  last_run_at timestamptz,
  last_artifact_sha256 text check (last_artifact_sha256 is null or last_artifact_sha256~'^[0-9a-f]{64}$'),
  last_error text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,name)
);

create table public.notification_delivery_preferences (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null,
  channels text[] not null default array['in_app']::text[]
    check (channels <@ array['in_app','email','push']::text[] and cardinality(channels) between 1 and 3),
  event_types text[] not null default array['critical_client','broken_promise','provider_failure']::text[],
  quiet_hours_start time not null default '20:00',
  quiet_hours_end time not null default '08:00',
  timezone text not null default 'America/Lima',
  updated_at timestamptz not null default clock_timestamp(),
  primary key (organization_id,profile_id),
  foreign key (profile_id,organization_id) references public.profiles(id,organization_id) on delete cascade
);

create table public.push_subscription_references (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null,
  provider_reference text not null check (length(trim(provider_reference)) between 8 and 300),
  endpoint_hash text not null check (endpoint_hash~'^[0-9a-f]{64}$'),
  device_label text not null check (length(trim(device_label)) between 2 and 80),
  status text not null default 'active' check (status in ('active','revoked','expired')),
  last_confirmed_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default clock_timestamp(),
  unique (profile_id,endpoint_hash),
  foreign key (profile_id,organization_id) references public.profiles(id,organization_id) on delete cascade
);

create table public.collection_strategy_experiments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 3 and 120),
  hypothesis text not null check (length(trim(hypothesis)) between 10 and 1000),
  variants jsonb not null check (jsonb_typeof(variants)='array' and jsonb_array_length(variants) between 2 and 6),
  primary_metric text not null check (primary_metric in ('recovered_amount','promise_kept','days_to_pay','contact_rate')),
  allocation_percent smallint not null default 10 check (allocation_percent between 1 and 100),
  status text not null default 'draft' check (status in ('draft','review','running','paused','completed','cancelled')),
  starts_at timestamptz,
  ends_at timestamptz,
  approved_by uuid references public.profiles(id) on delete restrict,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,name),
  check (ends_at is null or starts_at is null or ends_at>starts_at)
);

create table public.collection_strategy_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  experiment_id uuid not null references public.collection_strategy_experiments(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  variant_key text not null,
  assignment_hash text not null check (assignment_hash~'^[0-9a-f]{64}$'),
  assigned_at timestamptz not null default clock_timestamp(),
  outcome jsonb check (outcome is null or jsonb_typeof(outcome)='object'),
  measured_at timestamptz,
  unique (experiment_id,client_id)
);

create table public.collection_strategy_backtests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 3 and 120),
  configuration jsonb not null check (jsonb_typeof(configuration)='object'),
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  sample_started_on date not null,
  sample_ended_on date not null,
  metrics jsonb check (metrics is null or jsonb_typeof(metrics)='object'),
  artifact_sha256 text check (artifact_sha256 is null or artifact_sha256~'^[0-9a-f]{64}$'),
  locked_at timestamptz,
  attempts integer not null default 0 check (attempts>=0),
  last_error text,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  completed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check (sample_started_on<=sample_ended_on)
);

create table public.collection_model_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  model_key text not null,
  version integer not null check (version>0),
  role text not null check (role in ('champion','challenger','retired')),
  explanation_schema jsonb not null check (jsonb_typeof(explanation_schema)='object'),
  artifact_reference text not null check (length(trim(artifact_reference)) between 8 and 300),
  artifact_sha256 text not null check (artifact_sha256~'^[0-9a-f]{64}$'),
  approved_by uuid references public.profiles(id) on delete restrict,
  activated_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,model_key,version)
);

create table public.collection_model_monitoring_windows (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  model_version_id uuid not null references public.collection_model_versions(id) on delete cascade,
  window_started_at timestamptz not null,
  window_ended_at timestamptz not null,
  sample_size integer not null check (sample_size>=0),
  performance_score numeric(8,5),
  drift_score numeric(8,5),
  status text not null check (status in ('healthy','warning','blocked','insufficient_evidence')),
  metrics jsonb not null default '{}'::jsonb check (jsonb_typeof(metrics)='object'),
  created_at timestamptz not null default clock_timestamp(),
  check (window_started_at<window_ended_at),
  unique (model_version_id,window_started_at,window_ended_at)
);

create table public.trusted_device_references (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null,
  device_fingerprint_hash text not null check (device_fingerprint_hash~'^[0-9a-f]{64}$'),
  provider_reference text not null check (length(trim(provider_reference)) between 8 and 300),
  display_name text not null check (length(trim(display_name)) between 2 and 80),
  trust_level text not null default 'standard' check (trust_level in ('standard','financial','blocked')),
  last_seen_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (profile_id,device_fingerprint_hash),
  foreign key (profile_id,organization_id) references public.profiles(id,organization_id) on delete cascade
);

create table public.just_in_time_access_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  requested_permission text not null check (length(trim(requested_permission)) between 3 and 100),
  reason text not null check (length(trim(reason)) between 10 and 1000),
  duration_minutes integer not null check (duration_minutes between 5 and 60),
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired','revoked')),
  decided_by uuid references public.profiles(id) on delete restrict,
  decided_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check (decided_by is null or decided_by<>requested_by)
);

create table public.integration_approval_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 3 and 120),
  provider_key text not null check (length(trim(provider_key)) between 2 and 80),
  environment text not null check (environment in ('sandbox','production')),
  capabilities text[] not null check (cardinality(capabilities) between 1 and 12),
  status text not null default 'pending_security' check (status in (
    'pending_security','pending_contract','approved','rejected','revoked'
  )),
  requested_by uuid not null references public.profiles(id) on delete restrict,
  decided_by uuid references public.profiles(id) on delete restrict,
  decision_note text,
  decided_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,name,environment),
  check (decided_by is null or decided_by<>requested_by)
);

create table public.integration_delivery_endpoints (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  approval_request_id uuid not null references public.integration_approval_requests(id) on delete restrict,
  provider_key text not null,
  credential_reference text not null check (credential_reference !~* '(secret|bearer|token=|password)'),
  subscribed_events text[] not null default array['operational.report.ready.v1']::text[],
  status text not null default 'active' check (status in ('active','paused','revoked','degraded')),
  consecutive_failures integer not null default 0 check (consecutive_failures>=0),
  last_success_at timestamptz,
  last_failure_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,provider_key,credential_reference)
);

create table public.integration_delivery_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  endpoint_id uuid not null references public.integration_delivery_endpoints(id) on delete restrict,
  event_type text not null,
  idempotency_key text not null,
  payload jsonb not null check (jsonb_typeof(payload)='object'),
  payload_sha256 text not null check (payload_sha256~'^[0-9a-f]{64}$'),
  status text not null default 'queued' check (status in ('queued','processing','delivered','failed','dead_letter')),
  attempts integer not null default 0 check (attempts>=0),
  available_at timestamptz not null default clock_timestamp(),
  locked_at timestamptz,
  response_status integer,
  last_error text,
  delivered_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,idempotency_key)
);

create table public.retention_policy_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  version integer not null check (version>0),
  status text not null default 'draft' check (status in ('draft','review','active','superseded','rejected')),
  category_days jsonb not null check (jsonb_typeof(category_days)='object'),
  legal_basis text not null check (length(trim(legal_basis)) between 10 and 1000),
  requested_by uuid not null references public.profiles(id) on delete restrict,
  approved_by uuid references public.profiles(id) on delete restrict,
  activated_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,version),
  check (approved_by is null or approved_by<>requested_by)
);

create table public.fiscal_calendar_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 3 and 100),
  starts_month smallint not null check (starts_month between 1 and 12),
  close_day smallint not null check (close_day between 1 and 28),
  timezone text not null,
  currency text not null,
  status text not null default 'active' check (status in ('active','retired')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,name)
);

create table public.portal_payment_plan_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete restrict,
  invoice_ids uuid[] not null check (cardinality(invoice_ids) between 1 and 20),
  installment_count smallint not null check (installment_count between 2 and 12),
  first_due_on date not null,
  total_amount numeric(18,4) not null check (total_amount>0),
  currency text not null,
  note text check (note is null or length(note)<=1000),
  idempotency_key text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','active','completed','cancelled')),
  reviewed_by uuid references public.profiles(id) on delete restrict,
  reviewed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,idempotency_key)
);

create table public.portal_evidence_submissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete restrict,
  invoice_id uuid references public.invoices(id) on delete restrict,
  evidence_type text not null check (evidence_type in ('payment_receipt','dispute','delivery','identity','other')),
  object_reference text not null check (object_reference !~ '(^|/)\.\.(/|$)'),
  sha256 text not null check (sha256~'^[0-9a-f]{64}$'),
  status text not null default 'pending_review' check (status in ('pending_review','verified','rejected','archived')),
  reviewed_by uuid references public.profiles(id) on delete restrict,
  reviewed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,sha256)
);

create table public.feature_flag_lifecycle (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  flag_key text not null,
  owner_id uuid not null references public.profiles(id) on delete restrict,
  success_metric text not null check (length(trim(success_metric)) between 5 and 300),
  expires_at timestamptz not null,
  review_status text not null default 'scheduled' check (review_status in ('scheduled','keep','rollback','retired','overdue')),
  reviewed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  primary key (organization_id,flag_key)
);

create table public.production_validation_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  validation_type text not null check (validation_type in (
    'restore','pitr','regional_failover','chaos','load','provider_sandbox','accessibility','security_scan'
  )),
  environment text not null check (environment in ('sandbox','staging','production')),
  status text not null check (status in ('passed','failed','partial','insufficient_evidence')),
  release_id text not null,
  evidence_reference text not null check (evidence_reference~'^https://'),
  evidence_sha256 text not null check (evidence_sha256~'^[0-9a-f]{64}$'),
  metrics jsonb not null default '{}'::jsonb check (jsonb_typeof(metrics)='object'),
  started_at timestamptz not null,
  completed_at timestamptz not null,
  recorded_at timestamptz not null default clock_timestamp(),
  check (started_at<=completed_at),
  unique (organization_id,validation_type,environment,release_id,evidence_sha256)
);

create table public.user_presence_leases (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null,
  capability text not null,
  entity_type text,
  entity_id uuid,
  lease_id uuid not null default gen_random_uuid(),
  expires_at timestamptz not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (organization_id,profile_id,capability),
  foreign key (profile_id,organization_id) references public.profiles(id,organization_id) on delete cascade,
  check (expires_at<=updated_at+interval '2 minutes')
);

create index operational_work_items_queue_idx on public.operational_work_items
  (organization_id,status,priority,sla_due_at,created_at);
create index scheduled_reports_due_idx on public.scheduled_operational_reports (status,next_run_at);
create index strategy_experiments_status_idx on public.collection_strategy_experiments
  (organization_id,status,starts_at);
create index strategy_backtests_claim_idx on public.collection_strategy_backtests
  (status,created_at) where status in ('queued','processing');
create index strategy_assignments_org_variant_idx on public.collection_strategy_assignments
  (organization_id,experiment_id,variant_key);
create index model_monitoring_recent_idx on public.collection_model_monitoring_windows
  (organization_id,window_ended_at desc);
create index jit_access_queue_idx on public.just_in_time_access_requests
  (organization_id,status,created_at);
create index integration_approvals_queue_idx on public.integration_approval_requests
  (organization_id,status,created_at);
create index integration_delivery_claim_idx on public.integration_delivery_jobs
  (status,available_at,created_at) where status in ('queued','processing');
create index portal_plans_queue_idx on public.portal_payment_plan_requests
  (organization_id,status,created_at);
create index production_validation_recent_idx on public.production_validation_runs
  (organization_id,validation_type,completed_at desc);
create index presence_expiry_idx on public.user_presence_leases (expires_at);

create or replace function private.sync_collection_task_work_item()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.operational_work_items (organization_id,source_type,source_key,title,detail,
    priority,status,assigned_to,sla_due_at,completed_at,outcome)
  values (new.organization_id,'collection',new.id::text,new.title,
    coalesce('Factura '||new.invoice_id::text,'Gestión de cobranza'),new.priority,
    case when new.completed_at is null then 'open' else 'completed' end,new.assigned_to,new.due_at,
    new.completed_at,new.outcome)
  on conflict (organization_id,source_type,source_key) do update set title=excluded.title,
    detail=excluded.detail,priority=excluded.priority,status=excluded.status,
    assigned_to=excluded.assigned_to,sla_due_at=excluded.sla_due_at,
    completed_at=excluded.completed_at,outcome=excluded.outcome,
    version=public.operational_work_items.version+1,updated_at=clock_timestamp();
  return new;
end $$;
create trigger collection_tasks_sync_operational_item after insert or update on public.collection_tasks
for each row execute function private.sync_collection_task_work_item();

create or replace function private.sync_dispute_work_item()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.operational_work_items (organization_id,source_type,source_key,title,detail,
    priority,status,assigned_to,completed_at,outcome)
  values (new.organization_id,'dispute',new.id::text,'Disputa de factura',new.reason,'high',
    case when new.status='resolved' then 'completed' when new.status='resolving' then 'in_progress' else 'open' end,
    new.assigned_to,new.resolved_at,case when new.status='resolved' then 'Disputa resuelta' end)
  on conflict (organization_id,source_type,source_key) do update set detail=excluded.detail,
    status=excluded.status,assigned_to=excluded.assigned_to,completed_at=excluded.completed_at,
    outcome=excluded.outcome,version=public.operational_work_items.version+1,updated_at=clock_timestamp();
  return new;
end $$;
create trigger invoice_disputes_sync_operational_item after insert or update on public.invoice_disputes
for each row execute function private.sync_dispute_work_item();

create or replace function private.sync_financial_incident_work_item()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.operational_work_items (organization_id,source_type,source_key,title,detail,
    priority,status,assigned_to,sla_due_at,completed_at,outcome)
  values (new.organization_id,'incident',new.id::text,new.summary,new.incident_type,
    case new.severity when 'critical' then 'critical' when 'high' then 'high' when 'medium' then 'medium' else 'low' end,
    case new.status when 'closed' then 'completed' when 'mitigated' then 'blocked'
      when 'investigating' then 'in_progress' else 'open' end,new.assigned_to,
    new.detected_at+case new.severity when 'critical' then interval '1 hour'
      when 'high' then interval '4 hours' else interval '1 day' end,
    new.resolved_at,case when new.status='closed' then 'Incidente cerrado' end)
  on conflict (organization_id,source_type,source_key) do update set title=excluded.title,
    detail=excluded.detail,priority=excluded.priority,status=excluded.status,
    assigned_to=excluded.assigned_to,sla_due_at=excluded.sla_due_at,
    completed_at=excluded.completed_at,outcome=excluded.outcome,
    version=public.operational_work_items.version+1,updated_at=clock_timestamp();
  return new;
end $$;
create trigger financial_incidents_sync_operational_item after insert or update on public.financial_incidents
for each row execute function private.sync_financial_incident_work_item();

create or replace function private.sync_chargeback_work_item()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.operational_work_items (organization_id,source_type,source_key,title,detail,
    priority,status,sla_due_at,completed_at,outcome)
  values (new.organization_id,'chargeback',new.id::text,'Contracargo '||new.provider_case_id,
    concat(new.amount,' ',new.currency),'critical',
    case when new.status in ('won','lost','closed') then 'completed'
      when new.status='under_review' then 'in_progress' else 'open' end,new.evidence_due_at,
    case when new.status in ('won','lost','closed') then clock_timestamp() end,
    case when new.status in ('won','lost','closed') then 'Contracargo '||new.status end)
  on conflict (organization_id,source_type,source_key) do update set detail=excluded.detail,
    status=excluded.status,sla_due_at=excluded.sla_due_at,completed_at=excluded.completed_at,
    outcome=excluded.outcome,version=public.operational_work_items.version+1,updated_at=clock_timestamp();
  return new;
end $$;
create trigger payment_chargebacks_sync_operational_item after insert or update on public.payment_chargebacks
for each row execute function private.sync_chargeback_work_item();

create or replace function private.sync_financial_approval_work_item()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.operational_work_items (organization_id,source_type,source_key,title,detail,
    priority,status,sla_due_at,completed_at,outcome)
  values (new.organization_id,'approval',new.id::text,'Aprobación: '||new.operation,
    concat(new.rationale,' · ',new.amount,' ',new.currency),
    case when new.amount>=10000 then 'critical' else 'high' end,
    case new.status when 'pending' then 'open' when 'approved' then 'in_progress'
      else 'completed' end,new.expires_at,
    case when new.status in ('rejected','consumed','expired') then coalesce(new.consumed_at,new.decided_at,clock_timestamp()) end,
    case when new.status<>'pending' then 'Aprobación '||new.status end)
  on conflict (organization_id,source_type,source_key) do update set detail=excluded.detail,
    priority=excluded.priority,status=excluded.status,sla_due_at=excluded.sla_due_at,
    completed_at=excluded.completed_at,outcome=excluded.outcome,
    version=public.operational_work_items.version+1,updated_at=clock_timestamp();
  return new;
end $$;
create trigger financial_approvals_sync_operational_item after insert or update on public.financial_approval_requests
for each row execute function private.sync_financial_approval_work_item();

create or replace function private.sync_reconciliation_work_item()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.operational_work_items (organization_id,source_type,source_key,title,detail,
    priority,status,completed_at,outcome)
  values (new.organization_id,'reconciliation',new.id::text,'Excepción de conciliación',
    new.exception_type,'high',case new.status when 'open' then 'open'
      when 'investigating' then 'in_progress' else 'completed' end,new.resolved_at,
    case when new.status in ('resolved','ignored') then coalesce(new.resolution_note,new.status) end)
  on conflict (organization_id,source_type,source_key) do update set detail=excluded.detail,
    status=excluded.status,completed_at=excluded.completed_at,outcome=excluded.outcome,
    version=public.operational_work_items.version+1,updated_at=clock_timestamp();
  return new;
end $$;
create trigger reconciliation_exceptions_sync_operational_item after insert or update on public.payment_reconciliation_exceptions
for each row execute function private.sync_reconciliation_work_item();

revoke all on function private.sync_collection_task_work_item(),
  private.sync_dispute_work_item(),private.sync_financial_incident_work_item(),
  private.sync_chargeback_work_item(),private.sync_financial_approval_work_item(),
  private.sync_reconciliation_work_item() from public,anon,authenticated;

insert into public.operational_work_items (organization_id,source_type,source_key,title,detail,
  priority,status,assigned_to,sla_due_at,completed_at,outcome)
select organization_id,'collection',id::text,title,coalesce('Factura '||invoice_id::text,'Gestión de cobranza'),
  priority,case when completed_at is null then 'open' else 'completed' end,assigned_to,due_at,completed_at,outcome
from public.collection_tasks on conflict (organization_id,source_type,source_key) do nothing;
insert into public.operational_work_items (organization_id,source_type,source_key,title,detail,
  priority,status,assigned_to,completed_at,outcome)
select organization_id,'dispute',id::text,'Disputa de factura',reason,'high',
  case when status='resolved' then 'completed' when status='resolving' then 'in_progress' else 'open' end,
  assigned_to,resolved_at,case when status='resolved' then 'Disputa resuelta' end
from public.invoice_disputes on conflict (organization_id,source_type,source_key) do nothing;
insert into public.operational_work_items (organization_id,source_type,source_key,title,detail,
  priority,status,assigned_to,sla_due_at,completed_at,outcome)
select organization_id,'incident',id::text,summary,incident_type,
  case severity when 'critical' then 'critical' when 'high' then 'high' when 'medium' then 'medium' else 'low' end,
  case status when 'closed' then 'completed' when 'mitigated' then 'blocked'
    when 'investigating' then 'in_progress' else 'open' end,assigned_to,
  detected_at+case severity when 'critical' then interval '1 hour'
    when 'high' then interval '4 hours' else interval '1 day' end,resolved_at,
  case when status='closed' then 'Incidente cerrado' end
from public.financial_incidents on conflict (organization_id,source_type,source_key) do nothing;
insert into public.operational_work_items (organization_id,source_type,source_key,title,detail,
  priority,status,sla_due_at,completed_at,outcome)
select organization_id,'approval',id::text,'Aprobación: '||operation,
  concat(rationale,' · ',amount,' ',currency),case when amount>=10000 then 'critical' else 'high' end,
  case status when 'pending' then 'open' when 'approved' then 'in_progress' else 'completed' end,
  expires_at,case when status in ('rejected','consumed','expired') then coalesce(consumed_at,decided_at,clock_timestamp()) end,
  case when status<>'pending' then 'Aprobación '||status end
from public.financial_approval_requests on conflict (organization_id,source_type,source_key) do nothing;
insert into public.operational_work_items (organization_id,source_type,source_key,title,detail,
  priority,status,completed_at,outcome)
select organization_id,'reconciliation',id::text,'Excepción de conciliación',exception_type,'high',
  case status when 'open' then 'open' when 'investigating' then 'in_progress' else 'completed' end,
  resolved_at,case when status in ('resolved','ignored') then coalesce(resolution_note,status) end
from public.payment_reconciliation_exceptions on conflict (organization_id,source_type,source_key) do nothing;

alter table public.operational_work_items enable row level security;
alter table public.saved_workspace_views enable row level security;
alter table public.scheduled_operational_reports enable row level security;
alter table public.notification_delivery_preferences enable row level security;
alter table public.push_subscription_references enable row level security;
alter table public.collection_strategy_experiments enable row level security;
alter table public.collection_strategy_assignments enable row level security;
alter table public.collection_strategy_backtests enable row level security;
alter table public.collection_model_versions enable row level security;
alter table public.collection_model_monitoring_windows enable row level security;
alter table public.trusted_device_references enable row level security;
alter table public.just_in_time_access_requests enable row level security;
alter table public.integration_approval_requests enable row level security;
alter table public.integration_delivery_endpoints enable row level security;
alter table public.integration_delivery_jobs enable row level security;
alter table public.retention_policy_versions enable row level security;
alter table public.fiscal_calendar_profiles enable row level security;
alter table public.portal_payment_plan_requests enable row level security;
alter table public.portal_evidence_submissions enable row level security;
alter table public.feature_flag_lifecycle enable row level security;
alter table public.production_validation_runs enable row level security;
alter table public.user_presence_leases enable row level security;

create policy operational_work_items_tenant_select on public.operational_work_items for select to authenticated using (organization_id=public.current_organization_id());
create policy saved_workspace_views_tenant_select on public.saved_workspace_views for select to authenticated using (organization_id=public.current_organization_id() and (owner_id=public.current_profile_id() or shared));
create policy scheduled_operational_reports_tenant_select on public.scheduled_operational_reports for select to authenticated using (organization_id=public.current_organization_id());
create policy notification_delivery_preferences_tenant_select on public.notification_delivery_preferences for select to authenticated using (organization_id=public.current_organization_id() and profile_id=public.current_profile_id());
create policy push_subscription_references_tenant_select on public.push_subscription_references for select to authenticated using (organization_id=public.current_organization_id() and profile_id=public.current_profile_id());
create policy collection_strategy_experiments_tenant_select on public.collection_strategy_experiments for select to authenticated using (organization_id=public.current_organization_id());
create policy collection_strategy_assignments_tenant_select on public.collection_strategy_assignments for select to authenticated using (organization_id=public.current_organization_id());
create policy collection_strategy_backtests_tenant_select on public.collection_strategy_backtests for select to authenticated using (organization_id=public.current_organization_id());
create policy collection_model_versions_tenant_select on public.collection_model_versions for select to authenticated using (organization_id=public.current_organization_id());
create policy collection_model_monitoring_windows_tenant_select on public.collection_model_monitoring_windows for select to authenticated using (organization_id=public.current_organization_id());
create policy trusted_device_references_tenant_select on public.trusted_device_references for select to authenticated using (organization_id=public.current_organization_id() and profile_id=public.current_profile_id());
create policy just_in_time_access_requests_tenant_select on public.just_in_time_access_requests for select to authenticated using (organization_id=public.current_organization_id());
create policy integration_approval_requests_tenant_select on public.integration_approval_requests for select to authenticated using (organization_id=public.current_organization_id());
create policy integration_delivery_endpoints_tenant_select on public.integration_delivery_endpoints for select to authenticated using (organization_id=public.current_organization_id());
create policy integration_delivery_jobs_tenant_select on public.integration_delivery_jobs for select to authenticated using (organization_id=public.current_organization_id());
create policy retention_policy_versions_tenant_select on public.retention_policy_versions for select to authenticated using (organization_id=public.current_organization_id());
create policy fiscal_calendar_profiles_tenant_select on public.fiscal_calendar_profiles for select to authenticated using (organization_id=public.current_organization_id());
create policy portal_payment_plan_requests_tenant_select on public.portal_payment_plan_requests for select to authenticated using (organization_id=public.current_organization_id());
create policy portal_evidence_submissions_tenant_select on public.portal_evidence_submissions for select to authenticated using (organization_id=public.current_organization_id());
create policy feature_flag_lifecycle_tenant_select on public.feature_flag_lifecycle for select to authenticated using (organization_id=public.current_organization_id());
create policy production_validation_runs_tenant_select on public.production_validation_runs for select to authenticated using (organization_id=public.current_organization_id());
create policy user_presence_leases_tenant_select on public.user_presence_leases for select to authenticated using (organization_id=public.current_organization_id() and expires_at>clock_timestamp());

revoke insert,update,delete on public.operational_work_items,public.saved_workspace_views,
  public.scheduled_operational_reports,public.notification_delivery_preferences,
  public.push_subscription_references,public.collection_strategy_experiments,
  public.collection_strategy_assignments,public.collection_strategy_backtests,
  public.collection_model_versions,public.collection_model_monitoring_windows,
  public.trusted_device_references,public.just_in_time_access_requests,
  public.integration_approval_requests,public.integration_delivery_endpoints,
  public.integration_delivery_jobs,public.retention_policy_versions,
  public.fiscal_calendar_profiles,public.portal_payment_plan_requests,
  public.portal_evidence_submissions,public.feature_flag_lifecycle,
  public.production_validation_runs,public.user_presence_leases from anon,authenticated;
grant select on public.operational_work_items,public.saved_workspace_views,
  public.scheduled_operational_reports,public.notification_delivery_preferences,
  public.push_subscription_references,public.collection_strategy_experiments,
  public.collection_strategy_assignments,public.collection_strategy_backtests,
  public.collection_model_versions,public.collection_model_monitoring_windows,
  public.trusted_device_references,public.just_in_time_access_requests,
  public.integration_approval_requests,public.integration_delivery_endpoints,
  public.integration_delivery_jobs,public.retention_policy_versions,
  public.fiscal_calendar_profiles,public.portal_payment_plan_requests,
  public.portal_evidence_submissions,public.feature_flag_lifecycle,
  public.production_validation_runs,public.user_presence_leases to authenticated;

create or replace function public.save_workspace_view(requested_name text,requested_capability text,
  requested_query jsonb,requested_shared boolean default false)
returns uuid language plpgsql security definer set search_path=public as $$
declare selected_id uuid;
begin
  insert into public.saved_workspace_views (organization_id,owner_id,name,capability,query,shared)
  values (public.current_organization_id(),public.current_profile_id(),trim(requested_name),
    requested_capability,requested_query,requested_shared and public.current_member_role() in ('owner','admin'))
  on conflict (organization_id,owner_id,name) do update set capability=excluded.capability,
    query=excluded.query,shared=excluded.shared,updated_at=clock_timestamp()
  returning id into selected_id;
  return selected_id;
end $$;

create or replace function public.create_operational_work_item(requested_source_type text,
  requested_source_key text,requested_title text,requested_detail text,requested_priority text,
  requested_sla_due_at timestamptz default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare selected_id uuid;
begin
  if public.current_member_role() not in ('owner','admin','collector') then
    raise exception 'Permiso insuficiente.' using errcode='42501';
  end if;
  insert into public.operational_work_items (organization_id,source_type,source_key,title,detail,priority,
    assigned_to,sla_due_at) values (public.current_organization_id(),requested_source_type,
    trim(requested_source_key),trim(requested_title),trim(coalesce(requested_detail,'')),requested_priority,
    public.current_profile_id(),requested_sla_due_at)
  on conflict (organization_id,source_type,source_key) do update set title=excluded.title,
    detail=excluded.detail,priority=excluded.priority,sla_due_at=excluded.sla_due_at,
    status=case when public.operational_work_items.status in ('completed','dismissed') then 'open'
      else public.operational_work_items.status end,version=public.operational_work_items.version+1,
    updated_at=clock_timestamp() returning id into selected_id;
  return selected_id;
end $$;

create or replace function public.complete_operational_work_item(requested_item_id uuid,
  requested_outcome text,requested_version integer)
returns void language plpgsql security definer set search_path=public as $$
begin
  if length(trim(coalesce(requested_outcome,'')))<3 then raise exception 'Resultado requerido.'; end if;
  update public.operational_work_items set status='completed',outcome=trim(requested_outcome),
    completed_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1
  where id=requested_item_id and organization_id=public.current_organization_id()
    and version=requested_version and status not in ('completed','dismissed')
    and (assigned_to is null or assigned_to=public.current_profile_id()
      or public.current_member_role() in ('owner','admin'));
  if not found then raise exception 'La tarea cambió o no está disponible.' using errcode='40001'; end if;
end $$;

create or replace function public.request_collection_strategy_backtest(requested_name text,
  requested_configuration jsonb,requested_started_on date,requested_ended_on date)
returns uuid language plpgsql security definer set search_path=public as $$
declare selected_id uuid;
begin
  if public.current_member_role() not in ('owner','admin','collector') then
    raise exception 'Permiso insuficiente.' using errcode='42501'; end if;
  if requested_ended_on<requested_started_on or requested_ended_on-requested_started_on>730
     or requested_configuration is null or jsonb_typeof(requested_configuration)<>'object' then
    raise exception 'Ventana o configuración inválida.'; end if;
  insert into public.collection_strategy_backtests (organization_id,name,configuration,
    sample_started_on,sample_ended_on,requested_by)
  values (public.current_organization_id(),trim(requested_name),requested_configuration,
    requested_started_on,requested_ended_on,public.current_profile_id()) returning id into selected_id;
  return selected_id;
end $$;

create or replace function public.create_collection_strategy_experiment(requested_name text,
  requested_hypothesis text,requested_variants jsonb,requested_metric text,
  requested_allocation smallint,requested_starts_at timestamptz,requested_ends_at timestamptz)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare selected_id uuid;
begin
  perform private.require_financial_step_up();
  if public.current_member_role() not in ('owner','admin') then
    raise exception 'Permiso insuficiente.' using errcode='42501'; end if;
  insert into public.collection_strategy_experiments (organization_id,name,hypothesis,variants,
    primary_metric,allocation_percent,status,starts_at,ends_at,approved_by,created_by)
  values (public.current_organization_id(),trim(requested_name),trim(requested_hypothesis),
    requested_variants,requested_metric,requested_allocation,'running',requested_starts_at,
    requested_ends_at,public.current_profile_id(),public.current_profile_id()) returning id into selected_id;
  return selected_id;
end $$;

create or replace function public.register_trusted_device(requested_fingerprint_hash text,
  requested_provider_reference text,requested_display_name text)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare selected_id uuid;
begin
  perform private.require_financial_step_up();
  insert into public.trusted_device_references (organization_id,profile_id,device_fingerprint_hash,
    provider_reference,display_name,trust_level)
  values (public.current_organization_id(),public.current_profile_id(),requested_fingerprint_hash,
    requested_provider_reference,trim(requested_display_name),'financial')
  on conflict (profile_id,device_fingerprint_hash) do update set provider_reference=excluded.provider_reference,
    display_name=excluded.display_name,trust_level='financial',revoked_at=null,last_seen_at=clock_timestamp()
  returning id into selected_id;
  return selected_id;
end $$;

create or replace function public.request_just_in_time_access(requested_permission text,
  requested_reason text,requested_duration_minutes integer)
returns uuid language plpgsql security definer set search_path=public as $$
declare selected_id uuid;
begin
  insert into public.just_in_time_access_requests (organization_id,requested_by,requested_permission,
    reason,duration_minutes) values (public.current_organization_id(),public.current_profile_id(),
    trim(requested_permission),trim(requested_reason),requested_duration_minutes) returning id into selected_id;
  return selected_id;
end $$;

create or replace function public.decide_just_in_time_access(requested_request_id uuid,
  requested_decision text,requested_note text)
returns void language plpgsql security definer set search_path=public,private as $$
begin
  perform private.require_financial_step_up();
  if public.current_member_role() not in ('owner','admin') or requested_decision not in ('approve','reject')
     or length(trim(coalesce(requested_note,'')))<5 then
    raise exception 'Decisión inválida.' using errcode='42501'; end if;
  update public.just_in_time_access_requests set status=case requested_decision when 'approve' then 'approved' else 'rejected' end,
    decided_by=public.current_profile_id(),decided_at=clock_timestamp(),
    expires_at=case requested_decision when 'approve' then clock_timestamp()+make_interval(mins=>duration_minutes) end
  where id=requested_request_id and organization_id=public.current_organization_id()
    and requested_by<>public.current_profile_id() and status='pending';
  if not found then raise exception 'Solicitud no disponible o falta separación de funciones.'; end if;
  insert into public.audit_events (organization_id,actor_id,entity_type,entity_id,action,metadata)
  values (public.current_organization_id(),public.current_profile_id(),'jit_access',requested_request_id,
    requested_decision,jsonb_build_object('note',trim(requested_note)));
end $$;

create or replace function public.submit_integration_approval(requested_name text,
  requested_provider_key text,requested_environment text,requested_capabilities text[])
returns uuid language plpgsql security definer set search_path=public as $$
declare selected_id uuid;
begin
  if public.current_member_role() not in ('owner','admin') then
    raise exception 'Permiso insuficiente.' using errcode='42501'; end if;
  insert into public.integration_approval_requests (organization_id,name,provider_key,environment,
    capabilities,requested_by) values (public.current_organization_id(),trim(requested_name),
    trim(requested_provider_key),requested_environment,requested_capabilities,public.current_profile_id())
  returning id into selected_id;
  return selected_id;
end $$;

create or replace function public.decide_integration_approval(requested_request_id uuid,
  requested_decision text,requested_note text,requested_credential_reference text default null)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare selected public.integration_approval_requests%rowtype; endpoint_id uuid;
begin
  perform private.require_financial_step_up();
  if public.current_member_role() not in ('owner','admin') or requested_decision not in ('approve','reject')
     or length(trim(coalesce(requested_note,'')))<5 then
    raise exception 'Decisión inválida.' using errcode='42501'; end if;
  select * into selected from public.integration_approval_requests where id=requested_request_id
    and organization_id=public.current_organization_id() and status in ('pending_security','pending_contract') for update;
  if selected.id is null or selected.requested_by=public.current_profile_id() then
    raise exception 'Solicitud no disponible o falta separación de funciones.'; end if;
  if requested_decision='approve' and length(trim(coalesce(requested_credential_reference,'')))<8 then
    raise exception 'La referencia de credencial administrada es obligatoria.'; end if;
  update public.integration_approval_requests set status=case requested_decision when 'approve' then 'approved' else 'rejected' end,
    decided_by=public.current_profile_id(),decision_note=trim(requested_note),decided_at=clock_timestamp()
  where id=selected.id;
  if requested_decision='approve' then
    insert into public.integration_delivery_endpoints (organization_id,approval_request_id,provider_key,
      credential_reference) values (selected.organization_id,selected.id,selected.provider_key,
      trim(requested_credential_reference)) returning id into endpoint_id;
  end if;
  return endpoint_id;
end $$;

create or replace function public.configure_retention_policy(requested_category_days jsonb,
  requested_legal_basis text)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare selected_id uuid; next_version integer;
begin
  perform private.require_financial_step_up();
  if public.current_member_role() not in ('owner','admin')
     or not (requested_category_days ?& array['clients','messages','audit','financial'])
     or exists (select 1 from jsonb_each_text(requested_category_days) item
       where item.value !~ '^\d+$' or item.value::integer not between 30 and 3650) then
    raise exception 'Política de retención inválida.' using errcode='22023'; end if;
  select coalesce(max(version),0)+1 into next_version from public.retention_policy_versions
    where organization_id=public.current_organization_id();
  insert into public.retention_policy_versions (organization_id,version,status,category_days,
    legal_basis,requested_by) values (public.current_organization_id(),next_version,'review',
    requested_category_days,trim(requested_legal_basis),public.current_profile_id()) returning id into selected_id;
  return selected_id;
end $$;

create or replace function public.schedule_operational_report(requested_name text,
  requested_type text,requested_recurrence text,requested_delivery_reference text)
returns uuid language plpgsql security definer set search_path=public as $$
declare selected_id uuid; next_run timestamptz;
begin
  if public.current_member_role() not in ('owner','admin','collector') then
    raise exception 'Permiso insuficiente.' using errcode='42501'; end if;
  next_run:=case requested_recurrence when 'daily' then clock_timestamp()+interval '1 day'
    when 'weekly' then clock_timestamp()+interval '7 days' else clock_timestamp()+interval '1 month' end;
  insert into public.scheduled_operational_reports (organization_id,name,report_type,recurrence,
    delivery_reference,next_run_at,created_by) values (public.current_organization_id(),trim(requested_name),
    requested_type,requested_recurrence,trim(requested_delivery_reference),next_run,public.current_profile_id())
  returning id into selected_id;
  return selected_id;
end $$;

create or replace function public.configure_feature_flag_lifecycle(requested_flag_key text,
  requested_success_metric text,requested_expires_at timestamptz)
returns void language plpgsql security definer set search_path=public,private as $$
begin
  perform private.require_financial_step_up();
  if public.current_member_role() not in ('owner','admin') or requested_expires_at<=clock_timestamp()+interval '1 day'
     or requested_expires_at>clock_timestamp()+interval '180 days' then
    raise exception 'Ciclo de vida inválido.' using errcode='22023'; end if;
  insert into public.feature_flags (organization_id,key,enabled,config)
  values (public.current_organization_id(),trim(requested_flag_key),false,jsonb_build_object('managed',true))
  on conflict (organization_id,key) do nothing;
  insert into public.feature_flag_lifecycle (organization_id,flag_key,owner_id,success_metric,expires_at)
  values (public.current_organization_id(),trim(requested_flag_key),public.current_profile_id(),
    trim(requested_success_metric),requested_expires_at)
  on conflict (organization_id,flag_key) do update set owner_id=excluded.owner_id,
    success_metric=excluded.success_metric,expires_at=excluded.expires_at,
    review_status='scheduled',reviewed_at=null;
end $$;

create or replace function public.configure_notification_preferences(requested_channels text[],
  requested_event_types text[],requested_quiet_start time,requested_quiet_end time,
  requested_timezone text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if cardinality(requested_event_types) not between 1 and 30
     or length(trim(coalesce(requested_timezone,''))) not between 3 and 80 then
    raise exception 'Preferencias inválidas.' using errcode='22023'; end if;
  insert into public.notification_delivery_preferences (organization_id,profile_id,channels,
    event_types,quiet_hours_start,quiet_hours_end,timezone)
  values (public.current_organization_id(),public.current_profile_id(),requested_channels,
    requested_event_types,requested_quiet_start,requested_quiet_end,requested_timezone)
  on conflict (organization_id,profile_id) do update set channels=excluded.channels,
    event_types=excluded.event_types,quiet_hours_start=excluded.quiet_hours_start,
    quiet_hours_end=excluded.quiet_hours_end,timezone=excluded.timezone,
    updated_at=clock_timestamp();
end $$;

create or replace function public.register_push_subscription_reference(requested_provider_reference text,
  requested_endpoint_hash text,requested_device_label text)
returns uuid language plpgsql security definer set search_path=public as $$
declare selected_id uuid;
begin
  insert into public.push_subscription_references (organization_id,profile_id,provider_reference,
    endpoint_hash,device_label) values (public.current_organization_id(),public.current_profile_id(),
    requested_provider_reference,requested_endpoint_hash,trim(requested_device_label))
  on conflict (profile_id,endpoint_hash) do update set provider_reference=excluded.provider_reference,
    device_label=excluded.device_label,status='active',last_confirmed_at=clock_timestamp()
  returning id into selected_id;
  return selected_id;
end $$;

create or replace function public.configure_fiscal_calendar(requested_name text,
  requested_starts_month smallint,requested_close_day smallint)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare selected_id uuid; organization public.organizations%rowtype;
begin
  perform private.require_financial_step_up();
  if public.current_member_role() not in ('owner','admin') then
    raise exception 'Permiso insuficiente.' using errcode='42501'; end if;
  select * into organization from public.organizations where id=public.current_organization_id();
  insert into public.fiscal_calendar_profiles (organization_id,name,starts_month,close_day,
    timezone,currency,created_by) values (organization.id,trim(requested_name),requested_starts_month,
    requested_close_day,organization.timezone,organization.currency,public.current_profile_id())
  returning id into selected_id;
  return selected_id;
end $$;

create or replace function public.renew_presence_lease(requested_capability text,
  requested_entity_type text default null,requested_entity_id uuid default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare selected_lease_id uuid:=gen_random_uuid();
begin
  insert into public.user_presence_leases (organization_id,profile_id,capability,entity_type,
    entity_id,lease_id,expires_at) values (public.current_organization_id(),public.current_profile_id(),
    trim(requested_capability),requested_entity_type,requested_entity_id,selected_lease_id,
    clock_timestamp()+interval '90 seconds')
  on conflict (organization_id,profile_id,capability) do update set entity_type=excluded.entity_type,
    entity_id=excluded.entity_id,lease_id=excluded.lease_id,expires_at=excluded.expires_at,
    updated_at=clock_timestamp();
  return selected_lease_id;
end $$;

create or replace function public.submit_portal_payment_plan(raw_session text,requested_invoice_ids uuid[],
  requested_installment_count smallint,requested_first_due_on date,requested_note text,
  requested_idempotency_key text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare selected_session record; request_id uuid; total numeric; currency_code text; invoice_count integer;
begin
  if auth.role()<>'service_role' or length(coalesce(raw_session,''))<>64
     or length(trim(coalesce(requested_idempotency_key,'')))<8 then
    raise exception 'Solicitud de portal inválida.' using errcode='42501'; end if;
  select organization_id,client_id into selected_session from public.portal_sessions
  where session_hash=encode(digest(raw_session,'sha256'),'hex') and revoked_at is null
    and expires_at>clock_timestamp() for update;
  if selected_session.organization_id is null then raise exception 'La sesión expiró.'; end if;
  select count(*),sum(outstanding_amount),min(currency) into invoice_count,total,currency_code
  from public.invoices where organization_id=selected_session.organization_id
    and client_id=selected_session.client_id and id=any(requested_invoice_ids)
    and status in ('pending','promised') and deleted_at is null;
  if invoice_count<>cardinality(requested_invoice_ids) or requested_first_due_on<current_date then
    raise exception 'Las facturas o la fecha no están disponibles.'; end if;
  insert into public.portal_payment_plan_requests (organization_id,client_id,invoice_ids,
    installment_count,first_due_on,total_amount,currency,note,idempotency_key)
  values (selected_session.organization_id,selected_session.client_id,requested_invoice_ids,
    requested_installment_count,requested_first_due_on,total,currency_code,
    nullif(trim(coalesce(requested_note,'')),''),requested_idempotency_key)
  on conflict (organization_id,idempotency_key) do nothing;
  select id into request_id from public.portal_payment_plan_requests
  where organization_id=selected_session.organization_id and idempotency_key=requested_idempotency_key;
  return jsonb_build_object('requestId',request_id,'status','pending');
end $$;

create or replace function public.submit_portal_evidence(raw_session text,requested_invoice_id uuid,
  requested_type text,requested_object_reference text,requested_sha256 text)
returns uuid language plpgsql security definer set search_path=public as $$
declare selected_session record; evidence_id uuid;
begin
  if auth.role()<>'service_role' or length(coalesce(raw_session,''))<>64 then
    raise exception 'Solicitud de portal inválida.' using errcode='42501'; end if;
  select organization_id,client_id into selected_session from public.portal_sessions
  where session_hash=encode(digest(raw_session,'sha256'),'hex') and revoked_at is null
    and expires_at>clock_timestamp();
  insert into public.portal_evidence_submissions (organization_id,client_id,invoice_id,
    evidence_type,object_reference,sha256)
  select selected_session.organization_id,selected_session.client_id,invoice.id,requested_type,
    requested_object_reference,requested_sha256 from public.invoices invoice
  where invoice.id=requested_invoice_id and invoice.organization_id=selected_session.organization_id
    and invoice.client_id=selected_session.client_id returning id into evidence_id;
  if evidence_id is null then raise exception 'Factura no disponible.'; end if;
  return evidence_id;
end $$;

create or replace function public.record_production_validation(requested_organization_id uuid,
  requested_type text,requested_environment text,requested_status text,requested_release_id text,
  requested_evidence_reference text,requested_evidence_sha256 text,requested_metrics jsonb,
  requested_started_at timestamptz,requested_completed_at timestamptz)
returns uuid language plpgsql security definer set search_path=public as $$
declare selected_id uuid;
begin
  if auth.role()<>'service_role' then raise exception 'Solo servicio.' using errcode='42501'; end if;
  insert into public.production_validation_runs (organization_id,validation_type,environment,status,
    release_id,evidence_reference,evidence_sha256,metrics,started_at,completed_at)
  values (requested_organization_id,requested_type,requested_environment,requested_status,
    requested_release_id,requested_evidence_reference,requested_evidence_sha256,
    requested_metrics,requested_started_at,requested_completed_at) returning id into selected_id;
  return selected_id;
end $$;

create or replace function public.register_collection_model_version(requested_organization_id uuid,
  requested_model_key text,requested_version integer,requested_role text,
  requested_explanation_schema jsonb,requested_artifact_reference text,
  requested_artifact_sha256 text,requested_approved_by uuid)
returns uuid language plpgsql security definer set search_path=public as $$
declare selected_id uuid;
begin
  if auth.role()<>'service_role' or requested_role not in ('champion','challenger')
     or not exists (select 1 from public.profiles where id=requested_approved_by
       and organization_id=requested_organization_id and role in ('owner','admin')) then
    raise exception 'Registro de modelo inválido.' using errcode='42501'; end if;
  if requested_role='champion' then
    update public.collection_model_versions set role='retired'
    where organization_id=requested_organization_id and model_key=requested_model_key
      and role='champion';
  end if;
  insert into public.collection_model_versions (organization_id,model_key,version,role,
    explanation_schema,artifact_reference,artifact_sha256,approved_by,activated_at)
  values (requested_organization_id,trim(requested_model_key),requested_version,requested_role,
    requested_explanation_schema,requested_artifact_reference,requested_artifact_sha256,
    requested_approved_by,case when requested_role='champion' then clock_timestamp() end)
  returning id into selected_id;
  return selected_id;
end $$;

create or replace function public.record_collection_model_monitoring(requested_organization_id uuid,
  requested_model_version_id uuid,requested_window_started_at timestamptz,
  requested_window_ended_at timestamptz,requested_sample_size integer,
  requested_performance_score numeric,requested_drift_score numeric,requested_metrics jsonb)
returns text language plpgsql security definer set search_path=public as $$
declare selected_status text;
begin
  if auth.role()<>'service_role' or not exists (select 1 from public.collection_model_versions
    where id=requested_model_version_id and organization_id=requested_organization_id) then
    raise exception 'Monitoreo de modelo inválido.' using errcode='42501'; end if;
  selected_status:=case when requested_sample_size<100 then 'insufficient_evidence'
    when requested_drift_score>=0.35 then 'blocked'
    when requested_drift_score>=0.20 or requested_performance_score<0.50 then 'warning'
    else 'healthy' end;
  insert into public.collection_model_monitoring_windows (organization_id,model_version_id,
    window_started_at,window_ended_at,sample_size,performance_score,drift_score,status,metrics)
  values (requested_organization_id,requested_model_version_id,requested_window_started_at,
    requested_window_ended_at,requested_sample_size,requested_performance_score,
    requested_drift_score,selected_status,requested_metrics);
  if selected_status='blocked' then
    insert into public.operational_work_items (organization_id,source_type,source_key,title,
      detail,priority,status,sla_due_at) values (requested_organization_id,'incident',
      'model:'||requested_model_version_id,'Modelo de cobranza bloqueado por drift',
      concat('drift=',requested_drift_score),'critical','open',clock_timestamp()+interval '4 hours')
    on conflict (organization_id,source_type,source_key) do update set detail=excluded.detail,
      status='open',priority='critical',sla_due_at=excluded.sla_due_at,
      version=public.operational_work_items.version+1,updated_at=clock_timestamp();
  end if;
  return selected_status;
end $$;

create or replace function public.run_platform_automation(batch_size integer default 20)
returns jsonb language plpgsql security definer set search_path=public as $$
declare selected public.collection_strategy_backtests%rowtype; processed integer:=0;
  eligible bigint; paid numeric; promise_rate numeric; metrics_value jsonb; digest_value text;
  reports_processed integer:=0; maintenance_count integer:=0; selected_report record;
  selected_endpoint_id uuid; report_digest text; delivery_digest text; report_payload jsonb;
begin
  if auth.role()<>'service_role' or batch_size not between 1 and 100 then
    raise exception 'Solo servicio.' using errcode='42501'; end if;
  for selected in select * from public.collection_strategy_backtests
    where status='queued' or (status='processing' and locked_at<clock_timestamp()-interval '10 minutes')
    order by created_at for update skip locked limit batch_size loop
    update public.collection_strategy_backtests set status='processing',locked_at=clock_timestamp(),
      attempts=attempts+1 where id=selected.id;
    begin
      select count(*),coalesce(sum(invoice.original_amount-invoice.outstanding_amount),0)
        into eligible,paid from public.invoices invoice where invoice.organization_id=selected.organization_id
        and invoice.issued_at between selected.sample_started_on and selected.sample_ended_on
        and invoice.deleted_at is null;
      select coalesce(avg(case when promise.kept then 1 when promise.kept is false then 0 else null end),0)
        into promise_rate from public.payment_promises promise
        where promise.organization_id=selected.organization_id
          and promise.created_at::date between selected.sample_started_on and selected.sample_ended_on;
      metrics_value:=jsonb_build_object('eligibleInvoices',eligible,'historicalRecovered',paid,
        'promiseKeptRate',promise_rate,'configuration',selected.configuration,
        'causalClaim',false,'warning','Resultado histórico; requiere experimento controlado para atribución causal.');
      digest_value:=encode(digest(metrics_value::text,'sha256'),'hex');
      update public.collection_strategy_backtests set status='completed',metrics=metrics_value,
        artifact_sha256=digest_value,completed_at=clock_timestamp(),locked_at=null,last_error=null
      where id=selected.id; processed:=processed+1;
    exception when others then
      update public.collection_strategy_backtests set status=case when attempts>=4 then 'failed' else 'queued' end,
        locked_at=null,last_error=left(sqlerrm,500) where id=selected.id;
    end;
  end loop;
  for selected_report in select * from public.scheduled_operational_reports
    where status='active' and next_run_at<=clock_timestamp()
    order by next_run_at for update skip locked limit batch_size loop
    report_digest:=encode(digest(concat_ws('|',selected_report.id,selected_report.report_type,
      selected_report.next_run_at::date),'sha256'),'hex');
    update public.scheduled_operational_reports set last_run_at=clock_timestamp(),
      last_artifact_sha256=report_digest,
      next_run_at=case recurrence when 'daily' then next_run_at+interval '1 day'
        when 'weekly' then next_run_at+interval '7 days' else next_run_at+interval '1 month' end,
      last_error=null where id=selected_report.id;
    select endpoint.id into selected_endpoint_id from public.integration_delivery_endpoints endpoint
      where endpoint.organization_id=selected_report.organization_id and endpoint.status='active'
        and endpoint.credential_reference=selected_report.delivery_reference
        and 'operational.report.ready.v1'=any(endpoint.subscribed_events) limit 1;
    if selected_endpoint_id is not null then
      report_payload:=jsonb_build_object('reportId',selected_report.id,
        'reportType',selected_report.report_type,'artifactSha256',report_digest,
        'generatedAt',clock_timestamp());
      delivery_digest:=encode(digest(report_payload::text,'sha256'),'hex');
      insert into public.integration_delivery_jobs (organization_id,endpoint_id,event_type,
        idempotency_key,payload,payload_sha256) values (selected_report.organization_id,
        selected_endpoint_id,'operational.report.ready.v1',
        'report:'||selected_report.id||':'||selected_report.next_run_at::date,
        report_payload,delivery_digest)
      on conflict (organization_id,idempotency_key) do nothing;
    end if;
    reports_processed:=reports_processed+1;
    selected_endpoint_id:=null;
  end loop;
  update public.just_in_time_access_requests set status='expired'
    where status='approved' and expires_at<=clock_timestamp();
  get diagnostics maintenance_count=row_count;
  delete from public.user_presence_leases where expires_at<=clock_timestamp();
  update public.feature_flag_lifecycle set review_status='overdue'
    where review_status='scheduled' and expires_at<=clock_timestamp();
  return jsonb_build_object('backtestsProcessed',processed,'reportsProcessed',reports_processed,
    'accessExpired',maintenance_count);
end $$;

create or replace function public.claim_integration_delivery_jobs(batch_size integer default 20)
returns table(id uuid,organization_id uuid,endpoint_id uuid,credential_reference text,
  provider_key text,event_type text,idempotency_key text,payload jsonb,payload_sha256 text)
language plpgsql security definer set search_path=public as $$
begin
  if auth.role()<>'service_role' or batch_size not between 1 and 100 then
    raise exception 'Solo servicio.' using errcode='42501'; end if;
  return query with selected as (select job.id from public.integration_delivery_jobs job
    where (job.status='queued' and job.available_at<=clock_timestamp())
      or (job.status='processing' and job.locked_at<clock_timestamp()-interval '10 minutes')
    order by job.created_at for update skip locked limit batch_size), claimed as (
    update public.integration_delivery_jobs job set status='processing',locked_at=clock_timestamp(),
      attempts=job.attempts+1 from selected where job.id=selected.id returning job.*)
  select claimed.id,claimed.organization_id,claimed.endpoint_id,endpoint.credential_reference,
    endpoint.provider_key,claimed.event_type,claimed.idempotency_key,claimed.payload,claimed.payload_sha256
  from claimed join public.integration_delivery_endpoints endpoint on endpoint.id=claimed.endpoint_id
  where endpoint.status='active';
end $$;

create or replace function public.complete_integration_delivery_job(requested_job_id uuid,
  requested_success boolean,requested_response_status integer default null,requested_error text default null)
returns void language plpgsql security definer set search_path=public as $$
declare selected public.integration_delivery_jobs%rowtype;
begin
  if auth.role()<>'service_role' then raise exception 'Solo servicio.' using errcode='42501'; end if;
  select * into selected from public.integration_delivery_jobs where id=requested_job_id for update;
  if selected.id is null or selected.status<>'processing' then raise exception 'Trabajo no disponible.'; end if;
  update public.integration_delivery_jobs set status=case when requested_success then 'delivered'
      when attempts>=8 then 'dead_letter' else 'queued' end,
    response_status=requested_response_status,last_error=case when requested_success then null else left(requested_error,500) end,
    delivered_at=case when requested_success then clock_timestamp() end,locked_at=null,
    available_at=case when requested_success then available_at
      else clock_timestamp()+least(interval '1 hour',interval '15 seconds'*power(2,least(attempts,8))) end
  where id=selected.id;
  update public.integration_delivery_endpoints set consecutive_failures=case when requested_success then 0 else consecutive_failures+1 end,
    last_success_at=case when requested_success then clock_timestamp() else last_success_at end,
    last_failure_at=case when requested_success then last_failure_at else clock_timestamp() end,
    status=case when not requested_success and consecutive_failures+1>=5 then 'degraded' else status end
  where id=selected.endpoint_id;
end $$;

create or replace function public.operational_improvement_console()
returns jsonb language sql stable security definer set search_path=public as $$
  select jsonb_build_object(
    'computedAt',clock_timestamp(),
    'workItems',coalesce((select jsonb_agg(jsonb_build_object('id',id,'sourceType',source_type,
      'title',title,'detail',detail,'priority',priority,'status',status,'slaDueAt',sla_due_at,
      'assignedTo',assigned_to,'version',version) order by
      case priority when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end,sla_due_at nulls last)
      from (select * from public.operational_work_items where organization_id=public.current_organization_id()
        and status not in ('completed','dismissed') order by created_at desc limit 60) item),'[]'::jsonb),
    'savedViews',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'capability',capability,
      'query',query,'shared',shared) order by name) from public.saved_workspace_views
      where organization_id=public.current_organization_id()
        and (owner_id=public.current_profile_id() or shared)),'[]'::jsonb),
    'experiments',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'hypothesis',hypothesis,
      'metric',primary_metric,'allocationPercent',allocation_percent,'status',status,'startsAt',starts_at,'endsAt',ends_at)
      order by created_at desc) from public.collection_strategy_experiments
      where organization_id=public.current_organization_id()),'[]'::jsonb),
    'backtests',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'status',status,
      'metrics',metrics,'sha256',artifact_sha256,'createdAt',created_at,'lastError',last_error) order by created_at desc)
      from (select * from public.collection_strategy_backtests
        where organization_id=public.current_organization_id() order by created_at desc limit 20) backtest),'[]'::jsonb),
    'devices',coalesce((select jsonb_agg(jsonb_build_object('id',id,'displayName',display_name,
      'trustLevel',trust_level,'lastSeenAt',last_seen_at,'revokedAt',revoked_at) order by last_seen_at desc)
      from public.trusted_device_references where organization_id=public.current_organization_id()
        and profile_id=public.current_profile_id()),'[]'::jsonb),
    'accessRequests',coalesce((select jsonb_agg(jsonb_build_object('id',id,'permission',requested_permission,
      'reason',reason,'durationMinutes',duration_minutes,'status',status,'expiresAt',expires_at,'createdAt',created_at)
      order by created_at desc) from (select * from public.just_in_time_access_requests
        where organization_id=public.current_organization_id() order by created_at desc limit 20) request),'[]'::jsonb),
    'integrations',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'providerKey',provider_key,
      'environment',environment,'capabilities',capabilities,'status',status,'createdAt',created_at) order by created_at desc)
      from public.integration_approval_requests where organization_id=public.current_organization_id()),'[]'::jsonb),
    'reports',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'type',report_type,
      'recurrence',recurrence,'status',status,'nextRunAt',next_run_at,'lastRunAt',last_run_at,
      'sha256',last_artifact_sha256,'lastError',last_error) order by next_run_at)
      from public.scheduled_operational_reports where organization_id=public.current_organization_id()),'[]'::jsonb),
    'retentionPolicies',coalesce((select jsonb_agg(jsonb_build_object('id',id,'version',version,'status',status,
      'categoryDays',category_days,'legalBasis',legal_basis,'createdAt',created_at) order by version desc)
      from public.retention_policy_versions where organization_id=public.current_organization_id()),'[]'::jsonb),
    'featureFlags',coalesce((select jsonb_agg(jsonb_build_object('key',flag_key,'successMetric',success_metric,
      'expiresAt',expires_at,'reviewStatus',review_status) order by expires_at)
      from public.feature_flag_lifecycle where organization_id=public.current_organization_id()),'[]'::jsonb),
    'portalPlans',coalesce((select jsonb_agg(jsonb_build_object('id',id,'clientId',client_id,
      'installmentCount',installment_count,'totalAmount',total_amount,'currency',currency,'status',status,
      'createdAt',created_at) order by created_at desc) from (select * from public.portal_payment_plan_requests
        where organization_id=public.current_organization_id() order by created_at desc limit 20) plan),'[]'::jsonb),
    'validations',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',validation_type,
      'environment',environment,'status',status,'releaseId',release_id,'evidenceReference',evidence_reference,
      'completedAt',completed_at) order by completed_at desc) from (select * from public.production_validation_runs
        where organization_id=public.current_organization_id() order by completed_at desc limit 20) validation),'[]'::jsonb),
    'presence',coalesce((select jsonb_agg(jsonb_build_object('profileId',profile_id,'capability',capability,
      'entityType',entity_type,'entityId',entity_id,'expiresAt',expires_at) order by updated_at desc)
      from public.user_presence_leases where organization_id=public.current_organization_id()
        and expires_at>clock_timestamp()),'[]'::jsonb)
  )
$$;

revoke all on function public.save_workspace_view(text,text,jsonb,boolean),
  public.create_operational_work_item(text,text,text,text,text,timestamptz),
  public.complete_operational_work_item(uuid,text,integer),
  public.request_collection_strategy_backtest(text,jsonb,date,date),
  public.create_collection_strategy_experiment(text,text,jsonb,text,smallint,timestamptz,timestamptz),
  public.register_trusted_device(text,text,text),
  public.request_just_in_time_access(text,text,integer),
  public.decide_just_in_time_access(uuid,text,text),
  public.submit_integration_approval(text,text,text,text[]),
  public.decide_integration_approval(uuid,text,text,text),
  public.configure_retention_policy(jsonb,text),
  public.schedule_operational_report(text,text,text,text),
  public.configure_feature_flag_lifecycle(text,text,timestamptz),
  public.configure_notification_preferences(text[],text[],time,time,text),
  public.register_push_subscription_reference(text,text,text),
  public.configure_fiscal_calendar(text,smallint,smallint),
  public.renew_presence_lease(text,text,uuid),public.operational_improvement_console()
  from public,anon;
grant execute on function public.save_workspace_view(text,text,jsonb,boolean),
  public.create_operational_work_item(text,text,text,text,text,timestamptz),
  public.complete_operational_work_item(uuid,text,integer),
  public.request_collection_strategy_backtest(text,jsonb,date,date),
  public.create_collection_strategy_experiment(text,text,jsonb,text,smallint,timestamptz,timestamptz),
  public.register_trusted_device(text,text,text),
  public.request_just_in_time_access(text,text,integer),
  public.decide_just_in_time_access(uuid,text,text),
  public.submit_integration_approval(text,text,text,text[]),
  public.decide_integration_approval(uuid,text,text,text),
  public.configure_retention_policy(jsonb,text),
  public.schedule_operational_report(text,text,text,text),
  public.configure_feature_flag_lifecycle(text,text,timestamptz),
  public.configure_notification_preferences(text[],text[],time,time,text),
  public.register_push_subscription_reference(text,text,text),
  public.configure_fiscal_calendar(text,smallint,smallint),
  public.renew_presence_lease(text,text,uuid),public.operational_improvement_console()
  to authenticated;

revoke all on function public.submit_portal_payment_plan(text,uuid[],smallint,date,text,text),
  public.submit_portal_evidence(text,uuid,text,text,text),
  public.record_production_validation(uuid,text,text,text,text,text,text,jsonb,timestamptz,timestamptz),
  public.register_collection_model_version(uuid,text,integer,text,jsonb,text,text,uuid),
  public.record_collection_model_monitoring(uuid,uuid,timestamptz,timestamptz,integer,numeric,numeric,jsonb),
  public.run_platform_automation(integer),public.claim_integration_delivery_jobs(integer),
  public.complete_integration_delivery_job(uuid,boolean,integer,text)
  from public,anon,authenticated;
grant execute on function public.submit_portal_payment_plan(text,uuid[],smallint,date,text,text),
  public.submit_portal_evidence(text,uuid,text,text,text),
  public.record_production_validation(uuid,text,text,text,text,text,text,jsonb,timestamptz,timestamptz),
  public.register_collection_model_version(uuid,text,integer,text,jsonb,text,text,uuid),
  public.record_collection_model_monitoring(uuid,uuid,timestamptz,timestamptz,integer,numeric,numeric,jsonb),
  public.run_platform_automation(integer),public.claim_integration_delivery_jobs(integer),
  public.complete_integration_delivery_job(uuid,boolean,integer,text)
  to service_role;

insert into public.feature_flags (organization_id,key,enabled) values
  (null,'operational_hub_v1',false),(null,'collection_experiments_v1',false),
  (null,'portal_payment_plans_v1',false),(null,'integration_approvals_v1',false),
  (null,'authoritative_preferences_v1',false)
on conflict (organization_id,key) do nothing;
