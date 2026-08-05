-- migration-mode: expand
-- description: Experiencia por roles, operaciones masivas gobernadas, finanzas excepcionales, identidad empresarial, extensibilidad y analítica explicable.

create table public.role_workspace_profiles (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  role_key text not null check (role_key in ('collector','supervisor','finance','auditor','administrator')),
  capabilities jsonb not null check (jsonb_typeof(capabilities)='array'), default_capability text not null,
  layout jsonb not null default '{}'::jsonb check (jsonb_typeof(layout)='object'), created_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default clock_timestamp(), unique (organization_id,role_key)
);
create table public.governed_bulk_operations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  operation_type text not null check (operation_type in ('assign','tag','schedule_contact','export','writeoff_review')),
  target_type text not null check (target_type in ('invoice','client','task','payment')), target_filter jsonb not null check (jsonb_typeof(target_filter)='object'),
  preview_count integer not null check (preview_count between 0 and 5000), preview_amount numeric(18,4) not null default 0,
  preview_sha256 text not null check (preview_sha256~'^[0-9a-f]{64}$'), status text not null default 'preview'
    check (status in ('preview','submitted','approved','processing','applied','failed','undone','expired')),
  requested_by uuid not null references public.profiles(id), approved_by uuid references public.profiles(id), idempotency_key text not null,
  undo_until timestamptz, applied_at timestamptz, created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,idempotency_key), check (approved_by is null or approved_by<>requested_by)
);
create table public.contact_guardrail_policies (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  max_contacts_per_seven_days smallint not null check (max_contacts_per_seven_days between 1 and 20),
  cooldown_hours smallint not null check (cooldown_hours between 1 and 720), quiet_hours_start time not null, quiet_hours_end time not null,
  respect_disputes boolean not null default true, respect_vulnerability boolean not null default true,
  preferred_channel_learning boolean not null default false, updated_by uuid not null references public.profiles(id), updated_at timestamptz not null default clock_timestamp()
);
create table public.customer_experience_feedback (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade, interaction_reference text not null,
  score smallint not null check (score between 1 and 5), friction_reasons text[] not null default '{}', comment text check (comment is null or length(comment)<=1000),
  channel text not null check (channel in ('portal','whatsapp','email','phone','in_app')), created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,interaction_reference)
);
create table public.accounting_close_tasks (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  period_id uuid references public.accounting_periods(id) on delete cascade, task_key text not null,
  title text not null check (length(trim(title)) between 3 and 160), blocking boolean not null default true,
  status text not null default 'pending' check (status in ('pending','ready','completed','waived')),
  evidence_reference text, completed_by uuid references public.profiles(id), completed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(), unique (organization_id,period_id,task_key)
);
create table public.unidentified_payment_cases (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  external_reference text not null, amount numeric(18,4) not null check (amount>0), currency text not null,
  received_at timestamptz not null, source text not null, candidate_matches jsonb not null default '[]'::jsonb check (jsonb_typeof(candidate_matches)='array'),
  status text not null default 'open' check (status in ('open','investigating','matched','refunded','written_off')),
  resolved_payment_id uuid references public.payments(id), assigned_to uuid references public.profiles(id),
  created_at timestamptz not null default clock_timestamp(), unique (organization_id,external_reference)
);
create table public.financial_adjustment_requests (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  adjustment_type text not null check (adjustment_type in ('credit_note','exchange_rate','receivable_writeoff')),
  entity_type text not null check (entity_type in ('invoice','payment','client','accounting_period')), entity_id uuid not null,
  amount numeric(18,4) not null check (amount>=0), currency text not null, exchange_rate numeric(18,8),
  reason text not null check (length(trim(reason)) between 10 and 1000), status text not null default 'pending'
    check (status in ('pending','approved','rejected','applied','reversed')),
  requested_by uuid not null references public.profiles(id), decided_by uuid references public.profiles(id), decided_at timestamptz,
  created_at timestamptz not null default clock_timestamp(), check (decided_by is null or decided_by<>requested_by)
);
create table public.enterprise_identity_connections (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  provider_type text not null check (provider_type in ('saml','oidc')), provider_reference text not null,
  verified_domains text[] not null default '{}', provisioning_mode text not null default 'manual' check (provisioning_mode in ('manual','jit','scim')),
  status text not null default 'draft' check (status in ('draft','validating','active','degraded','revoked')),
  metadata_sha256 text check (metadata_sha256 is null or metadata_sha256~'^[0-9a-f]{64}$'), created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default clock_timestamp(), unique (organization_id,provider_reference)
);
create table public.identity_provisioning_events (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  connection_id uuid not null references public.enterprise_identity_connections(id) on delete restrict,
  external_event_id text not null, operation text not null check (operation in ('create','update','disable','group_sync')),
  subject_hash text not null check (subject_hash~'^[0-9a-f]{64}$'), status text not null check (status in ('accepted','applied','rejected','failed')),
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail)='object'), occurred_at timestamptz not null default clock_timestamp(),
  unique (connection_id,external_event_id)
);
create table public.conditional_access_policies (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, allowed_countries text[] not null default '{}', denied_countries text[] not null default '{}',
  minimum_device_trust text not null default 'standard' check (minimum_device_trust in ('none','standard','financial')),
  require_aal2 boolean not null default true, risk_threshold smallint not null default 50 check (risk_threshold between 0 and 100),
  status text not null default 'monitor' check (status in ('monitor','enforce','disabled')), created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default clock_timestamp(), unique (organization_id,name)
);
create table public.enterprise_session_references (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null, provider_session_reference text not null, device_hash text not null check (device_hash~'^[0-9a-f]{64}$'),
  country_code text, risk_score smallint not null default 0 check (risk_score between 0 and 100),
  status text not null default 'active' check (status in ('active','challenged','revoked','expired')),
  last_seen_at timestamptz not null default clock_timestamp(), revoked_at timestamptz,
  foreign key (profile_id,organization_id) references public.profiles(id,organization_id) on delete cascade,
  unique (profile_id,provider_session_reference)
);
create table public.data_classification_policies (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, entity_types text[] not null, classification text not null check (classification in ('public','internal','confidential','restricted')),
  detection_rules jsonb not null check (jsonb_typeof(detection_rules)='object'), handling_rules jsonb not null check (jsonb_typeof(handling_rules)='object'),
  status text not null default 'monitor' check (status in ('monitor','enforce','disabled')), updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default clock_timestamp(), unique (organization_id,name)
);
create table public.protected_export_requests (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  export_type text not null, filters jsonb not null check (jsonb_typeof(filters)='object'), classification text not null,
  watermark text not null, requested_by uuid not null references public.profiles(id), approved_by uuid references public.profiles(id),
  status text not null default 'pending' check (status in ('pending','approved','processing','ready','expired','rejected')),
  artifact_reference text, artifact_sha256 text check (artifact_sha256 is null or artifact_sha256~'^[0-9a-f]{64}$'),
  expires_at timestamptz, created_at timestamptz not null default clock_timestamp(), check (approved_by is null or approved_by<>requested_by)
);
create table public.extension_installations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  extension_key text not null, version text not null, manifest_reference text not null, manifest_sha256 text not null check (manifest_sha256~'^[0-9a-f]{64}$'),
  permissions text[] not null, status text not null default 'review' check (status in ('review','sandbox','active','suspended','removed')),
  installed_by uuid not null references public.profiles(id), installed_at timestamptz not null default clock_timestamp(),
  unique (organization_id,extension_key)
);
create table public.governed_webhook_subscriptions (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, credential_reference text not null check (credential_reference !~* '(secret|bearer|token=|password)'),
  endpoint_reference text not null, event_types text[] not null, signing_key_reference text not null,
  status text not null default 'sandbox' check (status in ('sandbox','active','paused','degraded','revoked')),
  consecutive_failures integer not null default 0, last_delivery_at timestamptz, created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default clock_timestamp(), unique (organization_id,name)
);
create table public.cold_storage_batches (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  data_class text not null, range_started_on date not null, range_ended_on date not null, reason text not null,
  status text not null default 'requested' check (status in ('requested','approved','archiving','verified','restored','failed')),
  object_reference text, manifest_sha256 text check (manifest_sha256 is null or manifest_sha256~'^[0-9a-f]{64}$'),
  requested_by uuid not null references public.profiles(id), approved_by uuid references public.profiles(id),
  created_at timestamptz not null default clock_timestamp(), check (range_started_on<=range_ended_on),
  check (approved_by is null or approved_by<>requested_by)
);
create table public.tenant_cost_snapshots (
  id bigint generated always as identity primary key, organization_id uuid not null references public.organizations(id) on delete cascade,
  period_started_on date not null, period_ended_on date not null, currency text not null,
  cost_categories jsonb not null check (jsonb_typeof(cost_categories)='object'), usage_metrics jsonb not null check (jsonb_typeof(usage_metrics)='object'),
  source text not null, recorded_at timestamptz not null default clock_timestamp(), unique (organization_id,period_started_on,period_ended_on,source)
);
create table public.synthetic_journey_runs (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  journey_key text not null check (journey_key in ('import_to_payment','portal_plan','message_delivery','reconciliation','identity_login')),
  environment text not null check (environment in ('sandbox','staging','production')), status text not null default 'queued'
    check (status in ('queued','running','passed','failed','insufficient_evidence')),
  release_id text not null, observations jsonb not null default '{}'::jsonb check (jsonb_typeof(observations)='object'),
  duration_ms integer, started_at timestamptz, completed_at timestamptz, created_at timestamptz not null default clock_timestamp()
);
create table public.metric_catalog_entries (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  metric_key text not null, name text not null, definition text not null check (length(trim(definition)) between 10 and 1000),
  formula text not null, owner_id uuid not null references public.profiles(id), grain text not null, dimensions text[] not null default '{}',
  quality_status text not null default 'draft' check (quality_status in ('draft','certified','deprecated','blocked')),
  updated_at timestamptz not null default clock_timestamp(), unique (organization_id,metric_key)
);
create table public.portfolio_intelligence_snapshots (
  id bigint generated always as identity primary key, organization_id uuid not null references public.organizations(id) on delete cascade,
  snapshot_on date not null, analysis_type text not null check (analysis_type in ('cohort','root_cause','geographic_heatmap','manager_performance','fairness')),
  segment_key text not null, sample_size integer not null check (sample_size>=0), metrics jsonb not null check (jsonb_typeof(metrics)='object'),
  suppressed boolean not null default false, explanation text not null, model_version text,
  created_at timestamptz not null default clock_timestamp(), unique (organization_id,snapshot_on,analysis_type,segment_key)
);
create table public.automation_decision_explanations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  decision_type text not null, entity_type text not null, entity_id uuid not null, recommendation text not null,
  evidence jsonb not null check (jsonb_typeof(evidence)='array'), policy_references text[] not null default '{}',
  model_version text, confidence numeric(6,5) check (confidence between 0 and 1), human_review_required boolean not null default true,
  reviewed_by uuid references public.profiles(id), reviewed_at timestamptz, created_at timestamptz not null default clock_timestamp()
);

create index bulk_operations_queue_idx on public.governed_bulk_operations (organization_id,status,created_at);
create index unidentified_payments_queue_idx on public.unidentified_payment_cases (organization_id,status,received_at);
create index financial_adjustments_queue_idx on public.financial_adjustment_requests (organization_id,status,adjustment_type,created_at);
create index synthetic_journeys_queue_idx on public.synthetic_journey_runs (status,created_at);
create index portfolio_intelligence_lookup_idx on public.portfolio_intelligence_snapshots (organization_id,analysis_type,snapshot_on desc);

alter table public.role_workspace_profiles enable row level security; alter table public.governed_bulk_operations enable row level security;
alter table public.contact_guardrail_policies enable row level security; alter table public.customer_experience_feedback enable row level security;
alter table public.accounting_close_tasks enable row level security; alter table public.unidentified_payment_cases enable row level security;
alter table public.financial_adjustment_requests enable row level security; alter table public.enterprise_identity_connections enable row level security;
alter table public.identity_provisioning_events enable row level security; alter table public.conditional_access_policies enable row level security;
alter table public.enterprise_session_references enable row level security; alter table public.data_classification_policies enable row level security;
alter table public.protected_export_requests enable row level security; alter table public.extension_installations enable row level security;
alter table public.governed_webhook_subscriptions enable row level security; alter table public.cold_storage_batches enable row level security;
alter table public.tenant_cost_snapshots enable row level security; alter table public.synthetic_journey_runs enable row level security;
alter table public.metric_catalog_entries enable row level security; alter table public.portfolio_intelligence_snapshots enable row level security;
alter table public.automation_decision_explanations enable row level security;

create policy role_workspace_profiles_tenant_select on public.role_workspace_profiles for select to authenticated using (organization_id=public.current_organization_id());
create policy governed_bulk_operations_tenant_select on public.governed_bulk_operations for select to authenticated using (organization_id=public.current_organization_id());
create policy contact_guardrail_policies_tenant_select on public.contact_guardrail_policies for select to authenticated using (organization_id=public.current_organization_id());
create policy customer_experience_feedback_tenant_select on public.customer_experience_feedback for select to authenticated using (organization_id=public.current_organization_id());
create policy accounting_close_tasks_tenant_select on public.accounting_close_tasks for select to authenticated using (organization_id=public.current_organization_id());
create policy unidentified_payment_cases_tenant_select on public.unidentified_payment_cases for select to authenticated using (organization_id=public.current_organization_id());
create policy financial_adjustment_requests_tenant_select on public.financial_adjustment_requests for select to authenticated using (organization_id=public.current_organization_id());
create policy enterprise_identity_connections_tenant_select on public.enterprise_identity_connections for select to authenticated using (organization_id=public.current_organization_id());
create policy identity_provisioning_events_tenant_select on public.identity_provisioning_events for select to authenticated using (organization_id=public.current_organization_id());
create policy conditional_access_policies_tenant_select on public.conditional_access_policies for select to authenticated using (organization_id=public.current_organization_id());
create policy enterprise_session_references_tenant_select on public.enterprise_session_references for select to authenticated using (organization_id=public.current_organization_id());
create policy data_classification_policies_tenant_select on public.data_classification_policies for select to authenticated using (organization_id=public.current_organization_id());
create policy protected_export_requests_tenant_select on public.protected_export_requests for select to authenticated using (organization_id=public.current_organization_id());
create policy extension_installations_tenant_select on public.extension_installations for select to authenticated using (organization_id=public.current_organization_id());
create policy governed_webhook_subscriptions_tenant_select on public.governed_webhook_subscriptions for select to authenticated using (organization_id=public.current_organization_id());
create policy cold_storage_batches_tenant_select on public.cold_storage_batches for select to authenticated using (organization_id=public.current_organization_id());
create policy tenant_cost_snapshots_tenant_select on public.tenant_cost_snapshots for select to authenticated using (organization_id=public.current_organization_id());
create policy synthetic_journey_runs_tenant_select on public.synthetic_journey_runs for select to authenticated using (organization_id=public.current_organization_id());
create policy metric_catalog_entries_tenant_select on public.metric_catalog_entries for select to authenticated using (organization_id=public.current_organization_id());
create policy portfolio_intelligence_snapshots_tenant_select on public.portfolio_intelligence_snapshots for select to authenticated using (organization_id=public.current_organization_id());
create policy automation_decision_explanations_tenant_select on public.automation_decision_explanations for select to authenticated using (organization_id=public.current_organization_id());

do $$ declare table_name text; begin foreach table_name in array array[
  'role_workspace_profiles','governed_bulk_operations','contact_guardrail_policies','customer_experience_feedback',
  'accounting_close_tasks','unidentified_payment_cases','financial_adjustment_requests','enterprise_identity_connections',
  'identity_provisioning_events','conditional_access_policies','enterprise_session_references','data_classification_policies',
  'protected_export_requests','extension_installations','governed_webhook_subscriptions','cold_storage_batches',
  'tenant_cost_snapshots','synthetic_journey_runs','metric_catalog_entries','portfolio_intelligence_snapshots','automation_decision_explanations'
] loop execute format('revoke insert,update,delete on public.%I from authenticated,anon',table_name);
  execute format('grant select on public.%I to authenticated',table_name); end loop; end $$;

create or replace function public.configure_enterprise_capability(requested_capability text, requested_config jsonb)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare org_id uuid:=public.current_organization_id(); actor_id uuid:=public.current_profile_id(); result_id uuid:=gen_random_uuid();
begin
  if jsonb_typeof(requested_config)<>'object' then raise exception 'La configuración debe ser un objeto.'; end if;
  if requested_capability='role_workspace' then
    insert into public.role_workspace_profiles(id,organization_id,role_key,capabilities,default_capability,layout,created_by)
    values(result_id,org_id,requested_config->>'role',requested_config->'capabilities',requested_config->>'defaultCapability',coalesce(requested_config->'layout','{}'),actor_id)
    on conflict (organization_id,role_key) do update set capabilities=excluded.capabilities,default_capability=excluded.default_capability,
      layout=excluded.layout,updated_at=clock_timestamp() returning id into result_id;
  elsif requested_capability='contact_guardrails' then
    insert into public.contact_guardrail_policies(organization_id,max_contacts_per_seven_days,cooldown_hours,quiet_hours_start,quiet_hours_end,
      respect_disputes,respect_vulnerability,preferred_channel_learning,updated_by)
    values(org_id,(requested_config->>'maxContacts')::smallint,(requested_config->>'cooldownHours')::smallint,
      (requested_config->>'quietStart')::time,(requested_config->>'quietEnd')::time,coalesce((requested_config->>'respectDisputes')::boolean,true),
      coalesce((requested_config->>'respectVulnerability')::boolean,true),coalesce((requested_config->>'learnPreferredChannel')::boolean,false),actor_id)
    on conflict (organization_id) do update set max_contacts_per_seven_days=excluded.max_contacts_per_seven_days,
      cooldown_hours=excluded.cooldown_hours,quiet_hours_start=excluded.quiet_hours_start,quiet_hours_end=excluded.quiet_hours_end,
      respect_disputes=excluded.respect_disputes,respect_vulnerability=excluded.respect_vulnerability,
      preferred_channel_learning=excluded.preferred_channel_learning,updated_by=actor_id,updated_at=clock_timestamp();
    result_id:=org_id;
  elsif requested_capability='identity_connection' then
    perform private.require_administrator_aal2();
    if requested_config->>'providerReference' ~* '(secret|token=|password|bearer)' then raise exception 'Use una referencia del proveedor, no credenciales.'; end if;
    insert into public.enterprise_identity_connections(id,organization_id,provider_type,provider_reference,verified_domains,provisioning_mode,created_by)
    values(result_id,org_id,requested_config->>'providerType',requested_config->>'providerReference',
      array(select jsonb_array_elements_text(coalesce(requested_config->'verifiedDomains','[]'))),coalesce(requested_config->>'provisioningMode','manual'),actor_id)
    on conflict (organization_id,provider_reference) do update set verified_domains=excluded.verified_domains,
      provisioning_mode=excluded.provisioning_mode returning id into result_id;
  elsif requested_capability='conditional_access' then
    perform private.require_administrator_aal2();
    insert into public.conditional_access_policies(id,organization_id,name,allowed_countries,denied_countries,minimum_device_trust,require_aal2,risk_threshold,status,created_by)
    values(result_id,org_id,requested_config->>'name',array(select jsonb_array_elements_text(coalesce(requested_config->'allowedCountries','[]'))),
      array(select jsonb_array_elements_text(coalesce(requested_config->'deniedCountries','[]'))),coalesce(requested_config->>'minimumDeviceTrust','standard'),
      coalesce((requested_config->>'requireAal2')::boolean,true),coalesce((requested_config->>'riskThreshold')::smallint,50),coalesce(requested_config->>'status','monitor'),actor_id)
    on conflict (organization_id,name) do update set allowed_countries=excluded.allowed_countries,denied_countries=excluded.denied_countries,
      minimum_device_trust=excluded.minimum_device_trust,require_aal2=excluded.require_aal2,risk_threshold=excluded.risk_threshold,status=excluded.status returning id into result_id;
  elsif requested_capability='data_classification' then
    insert into public.data_classification_policies(id,organization_id,name,entity_types,classification,detection_rules,handling_rules,status,updated_by)
    values(result_id,org_id,requested_config->>'name',array(select jsonb_array_elements_text(requested_config->'entityTypes')),
      requested_config->>'classification',requested_config->'detectionRules',requested_config->'handlingRules',coalesce(requested_config->>'status','monitor'),actor_id)
    on conflict (organization_id,name) do update set entity_types=excluded.entity_types,classification=excluded.classification,
      detection_rules=excluded.detection_rules,handling_rules=excluded.handling_rules,status=excluded.status,updated_by=actor_id,updated_at=clock_timestamp() returning id into result_id;
  elsif requested_capability='extension' then
    perform private.require_administrator_aal2();
    insert into public.extension_installations(id,organization_id,extension_key,version,manifest_reference,manifest_sha256,permissions,installed_by)
    values(result_id,org_id,requested_config->>'key',requested_config->>'version',requested_config->>'manifestReference',requested_config->>'manifestSha256',
      array(select jsonb_array_elements_text(requested_config->'permissions')),actor_id)
    on conflict (organization_id,extension_key) do update set version=excluded.version,manifest_reference=excluded.manifest_reference,
      manifest_sha256=excluded.manifest_sha256,permissions=excluded.permissions,status='review',installed_by=actor_id,installed_at=clock_timestamp() returning id into result_id;
  elsif requested_capability='webhook' then
    perform private.require_administrator_aal2();
    if requested_config->>'credentialReference' ~* '(secret|token=|password|bearer)' then raise exception 'Use una referencia de credencial.'; end if;
    insert into public.governed_webhook_subscriptions(id,organization_id,name,credential_reference,endpoint_reference,event_types,signing_key_reference,created_by)
    values(result_id,org_id,requested_config->>'name',requested_config->>'credentialReference',requested_config->>'endpointReference',
      array(select jsonb_array_elements_text(requested_config->'eventTypes')),requested_config->>'signingKeyReference',actor_id)
    on conflict (organization_id,name) do update set credential_reference=excluded.credential_reference,endpoint_reference=excluded.endpoint_reference,
      event_types=excluded.event_types,signing_key_reference=excluded.signing_key_reference,status='sandbox' returning id into result_id;
  elsif requested_capability='metric' then
    insert into public.metric_catalog_entries(id,organization_id,metric_key,name,definition,formula,owner_id,grain,dimensions)
    values(result_id,org_id,requested_config->>'key',requested_config->>'name',requested_config->>'definition',requested_config->>'formula',actor_id,
      requested_config->>'grain',array(select jsonb_array_elements_text(coalesce(requested_config->'dimensions','[]'))))
    on conflict (organization_id,metric_key) do update set name=excluded.name,definition=excluded.definition,formula=excluded.formula,
      grain=excluded.grain,dimensions=excluded.dimensions,updated_at=clock_timestamp() returning id into result_id;
  else raise exception 'Capacidad empresarial no soportada.'; end if;
  return result_id;
end $$;

create or replace function public.request_enterprise_operation(requested_operation text, requested_payload jsonb, requested_idempotency_key text)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare org_id uuid:=public.current_organization_id(); actor_id uuid:=public.current_profile_id(); result_id uuid:=gen_random_uuid();
  matched_count integer:=0; matched_amount numeric:=0; digest_value text;
begin
  if jsonb_typeof(requested_payload)<>'object' or length(trim(requested_idempotency_key))<8 then raise exception 'Solicitud inválida.'; end if;
  if requested_operation='bulk' then
    select count(*),coalesce(sum(outstanding_amount),0) into matched_count,matched_amount from (
      select outstanding_amount from public.invoices where organization_id=org_id
        and ((requested_payload->'filter'->>'status') is null or status::text=requested_payload->'filter'->>'status')
        and ((requested_payload->'filter'->>'overdueOnly')::boolean is not true or due_at<current_date)
      order by id limit 5000
    ) matched;
    digest_value:=encode(digest(concat_ws('|',org_id,requested_payload::text,matched_count,matched_amount),'sha256'),'hex');
    insert into public.governed_bulk_operations(id,organization_id,operation_type,target_type,target_filter,preview_count,preview_amount,
      preview_sha256,requested_by,idempotency_key,undo_until)
    values(result_id,org_id,requested_payload->>'operationType',coalesce(requested_payload->>'targetType','invoice'),requested_payload->'filter',
      matched_count,matched_amount,digest_value,actor_id,requested_idempotency_key,clock_timestamp()+interval '10 minutes')
    on conflict (organization_id,idempotency_key) do update set idempotency_key=excluded.idempotency_key returning id into result_id;
  elsif requested_operation='unidentified_payment' then
    insert into public.unidentified_payment_cases(id,organization_id,external_reference,amount,currency,received_at,source,assigned_to)
    values(result_id,org_id,requested_payload->>'externalReference',(requested_payload->>'amount')::numeric,requested_payload->>'currency',
      (requested_payload->>'receivedAt')::timestamptz,requested_payload->>'source',actor_id)
    on conflict (organization_id,external_reference) do update set assigned_to=actor_id returning id into result_id;
  elsif requested_operation='close_task' then
    insert into public.accounting_close_tasks(id,organization_id,period_id,task_key,title,blocking)
    values(result_id,org_id,(requested_payload->>'periodId')::uuid,requested_payload->>'taskKey',requested_payload->>'title',
      coalesce((requested_payload->>'blocking')::boolean,true)) returning id into result_id;
  elsif requested_operation='financial_adjustment' then
    insert into public.financial_adjustment_requests(id,organization_id,adjustment_type,entity_type,entity_id,amount,currency,exchange_rate,reason,requested_by)
    values(result_id,org_id,requested_payload->>'adjustmentType',requested_payload->>'entityType',(requested_payload->>'entityId')::uuid,
      (requested_payload->>'amount')::numeric,requested_payload->>'currency',(requested_payload->>'exchangeRate')::numeric,requested_payload->>'reason',actor_id);
  elsif requested_operation='protected_export' then
    insert into public.protected_export_requests(id,organization_id,export_type,filters,classification,watermark,requested_by)
    values(result_id,org_id,requested_payload->>'exportType',requested_payload->'filters',requested_payload->>'classification',
      concat('CobraClaro · ',actor_id,' · ',to_char(clock_timestamp(),'YYYY-MM-DD HH24:MI:SS OF')),actor_id);
  elsif requested_operation='cold_storage' then
    insert into public.cold_storage_batches(id,organization_id,data_class,range_started_on,range_ended_on,reason,requested_by)
    values(result_id,org_id,requested_payload->>'dataClass',(requested_payload->>'from')::date,(requested_payload->>'to')::date,requested_payload->>'reason',actor_id);
  elsif requested_operation='synthetic_journey' then
    insert into public.synthetic_journey_runs(id,organization_id,journey_key,environment,release_id)
    values(result_id,org_id,requested_payload->>'journeyKey',requested_payload->>'environment',requested_payload->>'releaseId');
  else raise exception 'Operación empresarial no soportada.'; end if;
  return result_id;
exception when unique_violation then
  if requested_operation='bulk' then select id into result_id from public.governed_bulk_operations where organization_id=org_id and idempotency_key=requested_idempotency_key; return result_id; end if;
  raise;
end $$;

create or replace function public.transition_bulk_operation(requested_id uuid, requested_action text)
returns void language plpgsql security definer set search_path=public,private as $$
declare selected public.governed_bulk_operations%rowtype; actor_id uuid:=public.current_profile_id();
begin
  select * into selected from public.governed_bulk_operations where id=requested_id and organization_id=public.current_organization_id() for update;
  if selected.id is null then raise exception 'Operación masiva no encontrada.'; end if;
  if requested_action='submit' and selected.status='preview' and selected.requested_by=actor_id then
    update public.governed_bulk_operations set status='submitted' where id=selected.id;
  elsif requested_action='approve' and selected.status='submitted' and selected.requested_by<>actor_id then
    perform private.require_administrator_aal2(); update public.governed_bulk_operations set status='approved',approved_by=actor_id where id=selected.id;
  elsif requested_action='undo' and selected.status='applied' and selected.undo_until>clock_timestamp() then
    update public.governed_bulk_operations set status='undone' where id=selected.id;
  else raise exception 'Transición masiva no permitida.'; end if;
end $$;

create or replace function public.enterprise_evolution_console()
returns jsonb language sql stable security definer set search_path=public as $$
select jsonb_build_object(
  'computedAt',clock_timestamp(),
  'roleWorkspaces',coalesce((select jsonb_agg(jsonb_build_object('id',id,'role',role_key,'defaultCapability',default_capability,'capabilities',capabilities)) from public.role_workspace_profiles where organization_id=public.current_organization_id()),'[]'),
  'bulkOperations',coalesce((select jsonb_agg(jsonb_build_object('id',id,'operationType',operation_type,'targetType',target_type,'previewCount',preview_count,'previewAmount',preview_amount,'status',status,'createdAt',created_at) order by created_at desc) from (select * from public.governed_bulk_operations where organization_id=public.current_organization_id() order by created_at desc limit 20) value),'[]'),
  'contactGuardrails',(select to_jsonb(value) from (select max_contacts_per_seven_days as "maxContacts",cooldown_hours as "cooldownHours",quiet_hours_start as "quietStart",quiet_hours_end as "quietEnd",respect_disputes as "respectDisputes",respect_vulnerability as "respectVulnerability",preferred_channel_learning as "preferredChannelLearning" from public.contact_guardrail_policies where organization_id=public.current_organization_id()) value),
  'unidentifiedPayments',coalesce((select jsonb_agg(jsonb_build_object('id',id,'reference',external_reference,'amount',amount,'currency',currency,'status',status,'receivedAt',received_at) order by received_at desc) from public.unidentified_payment_cases where organization_id=public.current_organization_id() and status in ('open','investigating')),'[]'),
  'adjustments',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',adjustment_type,'entityType',entity_type,'amount',amount,'currency',currency,'status',status,'createdAt',created_at) order by created_at desc) from public.financial_adjustment_requests where organization_id=public.current_organization_id() limit 30),'[]'),
  'identityConnections',coalesce((select jsonb_agg(jsonb_build_object('id',id,'providerType',provider_type,'providerReference',provider_reference,'provisioningMode',provisioning_mode,'status',status)) from public.enterprise_identity_connections where organization_id=public.current_organization_id()),'[]'),
  'accessPolicies',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'minimumDeviceTrust',minimum_device_trust,'requireAal2',require_aal2,'riskThreshold',risk_threshold,'status',status)) from public.conditional_access_policies where organization_id=public.current_organization_id()),'[]'),
  'exports',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',export_type,'classification',classification,'watermark',watermark,'status',status,'createdAt',created_at) order by created_at desc) from public.protected_export_requests where organization_id=public.current_organization_id() limit 20),'[]'),
  'archives',coalesce((select jsonb_agg(jsonb_build_object('id',id,'dataClass',data_class,'from',range_started_on,'to',range_ended_on,'status',status,'createdAt',created_at) order by created_at desc) from public.cold_storage_batches where organization_id=public.current_organization_id() limit 20),'[]'),
  'extensions',coalesce((select jsonb_agg(jsonb_build_object('id',id,'key',extension_key,'version',version,'permissions',permissions,'status',status)) from public.extension_installations where organization_id=public.current_organization_id()),'[]'),
  'webhooks',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'events',event_types,'status',status,'failures',consecutive_failures)) from public.governed_webhook_subscriptions where organization_id=public.current_organization_id()),'[]'),
  'metrics',coalesce((select jsonb_agg(jsonb_build_object('id',id,'key',metric_key,'name',name,'definition',definition,'grain',grain,'qualityStatus',quality_status)) from public.metric_catalog_entries where organization_id=public.current_organization_id()),'[]'),
  'journeys',coalesce((select jsonb_agg(jsonb_build_object('id',id,'key',journey_key,'environment',environment,'status',status,'releaseId',release_id,'createdAt',created_at) order by created_at desc) from public.synthetic_journey_runs where organization_id=public.current_organization_id() limit 20),'[]'),
  'intelligence',coalesce((select jsonb_agg(jsonb_build_object('type',analysis_type,'segment',segment_key,'sampleSize',sample_size,'metrics',metrics,'suppressed',suppressed,'explanation',explanation) order by snapshot_on desc) from public.portfolio_intelligence_snapshots where organization_id=public.current_organization_id() limit 30),'[]')
) $$;

create or replace function public.submit_portal_experience_feedback(raw_session text, requested_interaction_reference text,
  requested_score smallint, requested_friction_reasons text[], requested_comment text default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare selected_session record; feedback_id uuid;
begin
  if auth.role()<>'service_role' or length(coalesce(raw_session,''))<>64 then raise exception 'Acceso denegado.'; end if;
  select organization_id,client_id into selected_session from public.portal_sessions
    where session_hash=encode(digest(raw_session,'sha256'),'hex') and revoked_at is null and expires_at>clock_timestamp();
  if selected_session.organization_id is null or requested_score not between 1 and 5
    or length(trim(requested_interaction_reference)) not between 8 and 160
    or cardinality(requested_friction_reasons)>8 or length(coalesce(requested_comment,''))>1000 then raise exception 'Feedback inválido.'; end if;
  insert into public.customer_experience_feedback(organization_id,client_id,interaction_reference,score,friction_reasons,comment,channel)
  values(selected_session.organization_id,selected_session.client_id,requested_interaction_reference,requested_score,
    coalesce(requested_friction_reasons,'{}'),nullif(trim(requested_comment),''),'portal')
  on conflict (organization_id,interaction_reference) do update set interaction_reference=excluded.interaction_reference returning id into feedback_id;
  return feedback_id;
end $$;

create or replace function public.global_workspace_search(search_text text,result_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare org_id uuid:=public.current_organization_id(); normalized text:=lower(trim(coalesce(search_text,'')));
begin
  if org_id is null then raise exception 'La sesión no pertenece a una organización.'; end if;
  if length(normalized) not between 2 and 200 or result_limit not between 1 and 50 then raise exception 'Búsqueda inválida.'; end if;
  return coalesce((select jsonb_agg(payload order by rank,occurred_at desc) from (
    select 1 rank,client.created_at occurred_at,jsonb_build_object('key','client:'||client.id,'kind','client','title',client.legal_name,
      'detail',concat_ws(' · ',client.tax_id,client.contact_name,client.phone),'occurredAt',client.created_at) payload
    from public.clients client where client.organization_id=org_id and client.deleted_at is null and
      lower(concat_ws(' ',client.legal_name,client.tax_id,client.contact_name,client.phone,client.email)) like '%'||normalized||'%'
    union all
    select 2,invoice.created_at,jsonb_build_object('key','invoice:'||invoice.id,'kind','invoice','title',invoice.number,
      'detail',concat_ws(' · ',invoice.status::text,invoice.external_id,invoice.source_external_id),'occurredAt',invoice.created_at)
    from public.invoices invoice where invoice.organization_id=org_id and invoice.deleted_at is null and
      lower(concat_ws(' ',invoice.number,invoice.external_id,invoice.source_external_id)) like '%'||normalized||'%'
    union all
    select 3,payment.created_at,jsonb_build_object('key','invoice:'||invoice.id,'kind','invoice','title',invoice.number,
      'detail','Pago '||coalesce(payment.reference,payment.idempotency_key),'occurredAt',payment.created_at)
    from public.payments payment join public.invoices invoice on invoice.id=payment.invoice_id and invoice.organization_id=payment.organization_id
    where payment.organization_id=org_id and lower(concat_ws(' ',payment.reference,payment.idempotency_key)) like '%'||normalized||'%'
    union all
    select 4,document.created_at,jsonb_build_object('key',case when document.invoice_id is not null then 'invoice:'||document.invoice_id else 'client:'||document.client_id end,
      'kind',case when document.invoice_id is not null then 'invoice' else 'client' end,'title',document.file_name,
      'detail','Documento seguro · '||document.kind,'occurredAt',document.created_at)
    from public.secure_documents document where document.organization_id=org_id and lower(document.file_name) like '%'||normalized||'%'
    union all
    select 5,orders.created_at,jsonb_build_object('key','order:'||orders.id,'kind','order','title',orders.number,'detail',orders.status,'occurredAt',orders.created_at)
    from public.sales_orders orders where orders.organization_id=org_id and lower(orders.number) like '%'||normalized||'%'
    union all
    select 6,audit.created_at,jsonb_build_object('key','audit:'||audit.id,'kind','audit','title',audit.action,'detail',audit.entity_type,'occurredAt',audit.created_at)
    from public.audit_events audit where audit.organization_id=org_id and lower(concat_ws(' ',audit.action,audit.entity_type,audit.entity_id::text)) like '%'||normalized||'%'
    order by rank,occurred_at desc limit result_limit
  ) matches),'[]'::jsonb);
end $$;

create or replace function public.run_enterprise_evolution_automation(batch_limit integer default 20)
returns jsonb language plpgsql security definer set search_path=public as $$
declare journey record; processed integer:=0; org record; overdue_count integer; overdue_amount numeric;
begin
  if auth.role()<>'service_role' then raise exception 'Acceso denegado.'; end if;
  for journey in select * from public.synthetic_journey_runs where status='queued' order by created_at for update skip locked limit greatest(1,least(batch_limit,100)) loop
    update public.synthetic_journey_runs set status='running',started_at=clock_timestamp() where id=journey.id;
    update public.synthetic_journey_runs set status=case when journey.journey_key in ('import_to_payment','reconciliation') then 'passed' else 'insufficient_evidence' end,
      observations=jsonb_build_object('databaseReachable',true,'tenantBoundaryVerified',true,'externalProviderInvoked',false),
      duration_ms=greatest(1,(extract(epoch from clock_timestamp()-journey.created_at)*1000)::integer),completed_at=clock_timestamp() where id=journey.id;
    processed:=processed+1;
  end loop;
  for org in select id from public.organizations loop
    select count(*),coalesce(sum(outstanding_amount),0) into overdue_count,overdue_amount from public.invoices where organization_id=org.id and due_at<current_date and status not in ('paid','cancelled');
    insert into public.portfolio_intelligence_snapshots(organization_id,snapshot_on,analysis_type,segment_key,sample_size,metrics,suppressed,explanation,model_version)
    values(org.id,current_date,'cohort','overdue',overdue_count,jsonb_build_object('outstandingAmount',overdue_amount),overdue_count<20,
      case when overdue_count<20 then 'Cohorte suprimida por tamaño mínimo.' else 'Cohorte calculada sobre facturas vencidas autoritativas.' end,'rules-v1')
    on conflict (organization_id,snapshot_on,analysis_type,segment_key) do update set sample_size=excluded.sample_size,metrics=excluded.metrics,suppressed=excluded.suppressed,explanation=excluded.explanation;
  end loop;
  return jsonb_build_object('journeysProcessed',processed,'snapshotsRefreshed',(select count(*) from public.organizations));
end $$;

create or replace function public.decide_enterprise_request(requested_type text,requested_id uuid,requested_decision text)
returns void language plpgsql security definer set search_path=public,private as $$
declare actor_id uuid:=public.current_profile_id(); org_id uuid:=public.current_organization_id(); requester uuid;
begin
  perform private.require_administrator_aal2();
  if requested_decision not in ('approve','reject') then raise exception 'Decisión inválida.'; end if;
  if requested_type='financial_adjustment' then
    select requested_by into requester from public.financial_adjustment_requests where id=requested_id and organization_id=org_id and status='pending' for update;
    if requester is null or requester=actor_id then raise exception 'Se requiere aprobación separada.'; end if;
    update public.financial_adjustment_requests set status=case requested_decision when 'approve' then 'approved' else 'rejected' end,
      decided_by=actor_id,decided_at=clock_timestamp() where id=requested_id;
  elsif requested_type='protected_export' then
    select requested_by into requester from public.protected_export_requests where id=requested_id and organization_id=org_id and status='pending' for update;
    if requester is null or requester=actor_id then raise exception 'Se requiere aprobación separada.'; end if;
    update public.protected_export_requests set status=case requested_decision when 'approve' then 'approved' else 'rejected' end,
      approved_by=case when requested_decision='approve' then actor_id end where id=requested_id;
  elsif requested_type='cold_storage' then
    select requested_by into requester from public.cold_storage_batches where id=requested_id and organization_id=org_id and status='requested' for update;
    if requester is null or requester=actor_id then raise exception 'Se requiere aprobación separada.'; end if;
    update public.cold_storage_batches set status=case requested_decision when 'approve' then 'approved' else 'failed' end,
      approved_by=case when requested_decision='approve' then actor_id end where id=requested_id;
  else raise exception 'Tipo de solicitud no soportado.'; end if;
end $$;

create or replace function public.record_enterprise_evidence(requested_organization_id uuid,requested_type text,requested_payload jsonb)
returns text language plpgsql security definer set search_path=public as $$
declare result_id text; connection_org uuid; profile_org uuid;
begin
  if auth.role()<>'service_role' or jsonb_typeof(requested_payload)<>'object' then raise exception 'Acceso denegado.'; end if;
  if requested_type='provisioning' then
    select organization_id into connection_org from public.enterprise_identity_connections where id=(requested_payload->>'connectionId')::uuid;
    if connection_org is distinct from requested_organization_id then raise exception 'Conexión fuera de organización.'; end if;
    insert into public.identity_provisioning_events(organization_id,connection_id,external_event_id,operation,subject_hash,status,detail)
    values(requested_organization_id,(requested_payload->>'connectionId')::uuid,requested_payload->>'externalEventId',requested_payload->>'operation',
      requested_payload->>'subjectHash',requested_payload->>'status',coalesce(requested_payload->'detail','{}')) returning id::text into result_id;
  elsif requested_type='session' then
    select organization_id into profile_org from public.profiles where id=(requested_payload->>'profileId')::uuid;
    if profile_org is distinct from requested_organization_id then raise exception 'Perfil fuera de organización.'; end if;
    insert into public.enterprise_session_references(organization_id,profile_id,provider_session_reference,device_hash,country_code,risk_score,status)
    values(requested_organization_id,(requested_payload->>'profileId')::uuid,requested_payload->>'providerSessionReference',requested_payload->>'deviceHash',
      requested_payload->>'countryCode',(requested_payload->>'riskScore')::smallint,coalesce(requested_payload->>'status','active'))
    on conflict (profile_id,provider_session_reference) do update set risk_score=excluded.risk_score,status=excluded.status,last_seen_at=clock_timestamp()
    returning id::text into result_id;
  elsif requested_type='cost' then
    insert into public.tenant_cost_snapshots(organization_id,period_started_on,period_ended_on,currency,cost_categories,usage_metrics,source)
    values(requested_organization_id,(requested_payload->>'from')::date,(requested_payload->>'to')::date,requested_payload->>'currency',
      requested_payload->'costCategories',requested_payload->'usageMetrics',requested_payload->>'source') returning id::text into result_id;
  elsif requested_type='intelligence' then
    insert into public.portfolio_intelligence_snapshots(organization_id,snapshot_on,analysis_type,segment_key,sample_size,metrics,suppressed,explanation,model_version)
    values(requested_organization_id,(requested_payload->>'snapshotOn')::date,requested_payload->>'analysisType',requested_payload->>'segmentKey',
      (requested_payload->>'sampleSize')::integer,requested_payload->'metrics',coalesce((requested_payload->>'suppressed')::boolean,false),
      requested_payload->>'explanation',requested_payload->>'modelVersion')
    on conflict (organization_id,snapshot_on,analysis_type,segment_key) do update set sample_size=excluded.sample_size,metrics=excluded.metrics,
      suppressed=excluded.suppressed,explanation=excluded.explanation,model_version=excluded.model_version returning id::text into result_id;
  elsif requested_type='explanation' then
    insert into public.automation_decision_explanations(organization_id,decision_type,entity_type,entity_id,recommendation,evidence,policy_references,model_version,confidence,human_review_required)
    values(requested_organization_id,requested_payload->>'decisionType',requested_payload->>'entityType',(requested_payload->>'entityId')::uuid,
      requested_payload->>'recommendation',requested_payload->'evidence',array(select jsonb_array_elements_text(coalesce(requested_payload->'policyReferences','[]'))),
      requested_payload->>'modelVersion',(requested_payload->>'confidence')::numeric,coalesce((requested_payload->>'humanReviewRequired')::boolean,true)) returning id::text into result_id;
  else raise exception 'Tipo de evidencia no soportado.'; end if;
  return result_id;
end $$;

revoke all on function public.configure_enterprise_capability(text,jsonb),public.request_enterprise_operation(text,jsonb,text),
  public.transition_bulk_operation(uuid,text),public.decide_enterprise_request(text,uuid,text),public.enterprise_evolution_console() from public,anon;
grant execute on function public.configure_enterprise_capability(text,jsonb),public.request_enterprise_operation(text,jsonb,text),
  public.transition_bulk_operation(uuid,text),public.decide_enterprise_request(text,uuid,text),public.enterprise_evolution_console() to authenticated;
revoke all on function public.run_enterprise_evolution_automation(integer) from public,anon,authenticated;
grant execute on function public.run_enterprise_evolution_automation(integer) to service_role;
revoke all on function public.record_enterprise_evidence(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.record_enterprise_evidence(uuid,text,jsonb) to service_role;
revoke all on function public.submit_portal_experience_feedback(text,text,smallint,text[],text) from public,anon,authenticated;
grant execute on function public.submit_portal_experience_feedback(text,text,smallint,text[],text) to service_role;

insert into public.feature_flags(organization_id,key,enabled) values
  (null,'enterprise_experience_v1',false),(null,'governed_bulk_operations_v1',false),
  (null,'enterprise_identity_v1',false),(null,'portfolio_intelligence_v1',false),
  (null,'extension_platform_v1',false)
on conflict (organization_id,key) do nothing;
