-- migration-mode: expand
-- description: Activación, decisiones, alertas, calidad, forecasts, continuidad y gobierno de próxima evolución.

create table public.capability_activation_runs (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  capability_key text not null, provider_key text not null, environment text not null check (environment in ('sandbox','production')),
  checklist jsonb not null check (jsonb_typeof(checklist)='array'), required_evidence jsonb not null check (jsonb_typeof(required_evidence)='array'),
  status text not null default 'draft' check (status in ('draft','testing','evidence_review','approved','rejected','active','degraded')),
  credential_reference text not null check (credential_reference !~* '(secret|bearer|token=|password)'),
  requested_by uuid not null references public.profiles(id), approved_by uuid references public.profiles(id),
  evidence_reference text, evidence_sha256 text check (evidence_sha256 is null or evidence_sha256~'^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp(), updated_at timestamptz not null default clock_timestamp(),
  unique (organization_id,capability_key,provider_key,environment), check (approved_by is null or approved_by<>requested_by)
);
create table public.decision_recommendations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  entity_type text not null, entity_id uuid not null, recommendation_type text not null,
  recommendation jsonb not null check (jsonb_typeof(recommendation)='object'), evidence jsonb not null check (jsonb_typeof(evidence)='array'),
  confidence numeric(6,5) not null check (confidence between 0 and 1), policy_references text[] not null,
  status text not null default 'review' check (status in ('review','accepted','rejected','expired','superseded')),
  model_version text not null, human_review_required boolean not null default true, generated_at timestamptz not null default clock_timestamp(),
  reviewed_by uuid references public.profiles(id), reviewed_at timestamptz,
  unique (organization_id,entity_type,entity_id,recommendation_type,status)
);
create table public.strategic_alerts (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  alert_type text not null check (alert_type in ('promise_risk','sla_breach','approval_due','connector_degraded','privacy_expiry','security_incident','data_quality','forecast_variance')),
  severity text not null check (severity in ('info','low','medium','high','critical')), entity_type text not null, entity_id uuid,
  title text not null, detail text not null, deduplication_key text not null, status text not null default 'open'
    check (status in ('open','acknowledged','resolved','suppressed')), detected_at timestamptz not null default clock_timestamp(),
  acknowledged_by uuid references public.profiles(id), acknowledged_at timestamptz, resolved_at timestamptz,
  unique (organization_id,deduplication_key)
);
create table public.policy_design_versions (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  policy_key text not null, version integer not null check (version>0), policy_type text not null
    check (policy_type in ('contact','credit','charges','routing','security','retention')),
  visual_definition jsonb not null check (jsonb_typeof(visual_definition)='object'), compiled_definition jsonb not null check (jsonb_typeof(compiled_definition)='object'),
  simulation_id uuid references public.policy_simulation_runs(id), status text not null default 'draft'
    check (status in ('draft','review','approved','published','rejected','retired')),
  created_by uuid not null references public.profiles(id), approved_by uuid references public.profiles(id),
  created_at timestamptz not null default clock_timestamp(), published_at timestamptz,
  unique (organization_id,policy_key,version), check (approved_by is null or approved_by<>created_by)
);
create table public.data_quality_issues (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  issue_type text not null check (issue_type in ('duplicate','missing_field','stale','invalid','lineage_gap','conflict')),
  entity_type text not null, entity_reference_hash text not null check (entity_reference_hash~'^[0-9a-f]{64}$'),
  field_name text, severity text not null check (severity in ('low','medium','high','critical')),
  evidence jsonb not null check (jsonb_typeof(evidence)='object'), status text not null default 'open'
    check (status in ('open','investigating','resolved','accepted','false_positive')),
  assigned_to uuid references public.profiles(id), detected_at timestamptz not null default clock_timestamp(), resolved_at timestamptz,
  unique (organization_id,issue_type,entity_type,entity_reference_hash,field_name)
);
create table public.liquidity_forecast_scenarios (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, base_currency text not null, horizon_started_on date not null, horizon_ended_on date not null,
  assumptions jsonb not null check (jsonb_typeof(assumptions)='object'), status text not null default 'queued'
    check (status in ('queued','running','review','approved','failed','insufficient_evidence')),
  forecast jsonb, lower_bound numeric(18,4), expected_amount numeric(18,4), upper_bound numeric(18,4), confidence numeric(6,5),
  requested_by uuid not null references public.profiles(id), approved_by uuid references public.profiles(id),
  generated_at timestamptz, created_at timestamptz not null default clock_timestamp(),
  check (horizon_started_on<=horizon_ended_on), check (approved_by is null or approved_by<>requested_by),
  check (lower_bound is null or expected_amount is null or upper_bound is null or (lower_bound<=expected_amount and expected_amount<=upper_bound))
);
create table public.field_sync_batches (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  device_reference_hash text not null check (device_reference_hash~'^[0-9a-f]{64}$'), assigned_to uuid not null references public.profiles(id),
  operation_count integer not null check (operation_count between 1 and 500), payload_reference text not null,
  payload_sha256 text not null check (payload_sha256~'^[0-9a-f]{64}$'), status text not null default 'uploaded'
    check (status in ('uploaded','validating','applied','conflict','rejected')),
  conflict_summary jsonb, uploaded_at timestamptz not null default clock_timestamp(), applied_at timestamptz,
  unique (organization_id,device_reference_hash,payload_sha256)
);
create table public.incident_timeline_events (
  id bigint generated always as identity primary key, organization_id uuid not null references public.organizations(id) on delete cascade,
  incident_id uuid not null references public.security_operations_records(id) on delete cascade,
  event_type text not null check (event_type in ('opened','assigned','note','mitigation','communication','evidence','resolved','postmortem')),
  detail jsonb not null check (jsonb_typeof(detail)='object'), actor_id uuid references public.profiles(id),
  evidence_reference text, occurred_at timestamptz not null default clock_timestamp()
);
create table public.model_governance_reviews (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  model_key text not null, model_version text not null, review_type text not null check (review_type in ('release','drift','fairness','rollback','retirement')),
  metrics jsonb not null check (jsonb_typeof(metrics)='object'), thresholds jsonb not null check (jsonb_typeof(thresholds)='object'),
  findings jsonb not null check (jsonb_typeof(findings)='array'), status text not null default 'review'
    check (status in ('review','approved','rejected','monitor','rollback_required','retired')),
  requested_by uuid not null references public.profiles(id), approved_by uuid references public.profiles(id),
  evidence_reference text, created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,model_key,model_version,review_type), check (approved_by is null or approved_by<>requested_by)
);
create table public.integration_marketplace_installations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  integration_key text not null, version text not null, publisher_reference text not null, manifest_reference text not null,
  manifest_sha256 text not null check (manifest_sha256~'^[0-9a-f]{64}$'), permissions text[] not null,
  certification_profile jsonb not null check (jsonb_typeof(certification_profile)='object'), status text not null default 'requested'
    check (status in ('requested','review','approved','installed','rejected','revoked')),
  requested_by uuid not null references public.profiles(id), approved_by uuid references public.profiles(id),
  created_at timestamptz not null default clock_timestamp(), unique (organization_id,integration_key,version),
  check (approved_by is null or approved_by<>requested_by)
);
create table public.country_capability_profiles (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  country_code text not null check (country_code~'^[A-Z]{2}$'), version integer not null default 1 check (version>0),
  configuration jsonb not null check (jsonb_typeof(configuration)='object'), legal_evidence_reference text not null,
  status text not null default 'review' check (status in ('review','approved','active','rejected','retired')),
  requested_by uuid not null references public.profiles(id), approved_by uuid references public.profiles(id),
  created_at timestamptz not null default clock_timestamp(), unique (organization_id,country_code,version),
  check (approved_by is null or approved_by<>requested_by)
);
create table public.profitability_snapshots (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  period_started_on date not null, period_ended_on date not null, dimension_type text not null
    check (dimension_type in ('channel','case','collector','strategy','client','portfolio')), dimension_key text not null,
  currency text not null, recovered_amount numeric(18,4) not null, direct_cost numeric(18,4) not null,
  allocated_cost numeric(18,4) not null, contribution_amount numeric(18,4) generated always as (recovered_amount-direct_cost-allocated_cost) stored,
  source_references jsonb not null check (jsonb_typeof(source_references)='array'), evidence_sha256 text not null check (evidence_sha256~'^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp(), unique (organization_id,period_started_on,period_ended_on,dimension_type,dimension_key),
  check (period_started_on<=period_ended_on), check (recovered_amount>=0 and direct_cost>=0 and allocated_cost>=0)
);
create table public.accessibility_audit_runs (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  route text not null, standard text not null check (standard in ('wcag_2_2_aa','wcag_2_2_aaa')),
  assistive_technology text not null, environment text not null check (environment in ('local','staging','production')),
  release_id text not null, status text not null default 'queued' check (status in ('queued','running','passed','failed','insufficient_evidence')),
  violations jsonb, evidence_reference text, evidence_sha256 text check (evidence_sha256 is null or evidence_sha256~'^[0-9a-f]{64}$'),
  requested_by uuid not null references public.profiles(id), completed_at timestamptz, created_at timestamptz not null default clock_timestamp()
);

create index strategic_alert_queue_idx on public.strategic_alerts(organization_id,status,severity,detected_at desc);
create index activation_queue_idx on public.capability_activation_runs(organization_id,status,created_at);
create index recommendation_queue_idx on public.decision_recommendations(organization_id,status,generated_at desc);
create index data_quality_queue_idx on public.data_quality_issues(organization_id,status,severity,detected_at desc);
create index forecast_queue_idx on public.liquidity_forecast_scenarios(status,created_at);
create index accessibility_audit_queue_idx on public.accessibility_audit_runs(status,created_at);

alter table public.capability_activation_runs enable row level security; alter table public.decision_recommendations enable row level security;
alter table public.strategic_alerts enable row level security; alter table public.policy_design_versions enable row level security;
alter table public.data_quality_issues enable row level security; alter table public.liquidity_forecast_scenarios enable row level security;
alter table public.field_sync_batches enable row level security; alter table public.incident_timeline_events enable row level security;
alter table public.model_governance_reviews enable row level security; alter table public.integration_marketplace_installations enable row level security;
alter table public.country_capability_profiles enable row level security; alter table public.profitability_snapshots enable row level security;
alter table public.accessibility_audit_runs enable row level security;
create policy capability_activation_runs_tenant_select on public.capability_activation_runs for select to authenticated using (organization_id=public.current_organization_id());
create policy decision_recommendations_tenant_select on public.decision_recommendations for select to authenticated using (organization_id=public.current_organization_id());
create policy strategic_alerts_tenant_select on public.strategic_alerts for select to authenticated using (organization_id=public.current_organization_id());
create policy policy_design_versions_tenant_select on public.policy_design_versions for select to authenticated using (organization_id=public.current_organization_id());
create policy data_quality_issues_tenant_select on public.data_quality_issues for select to authenticated using (organization_id=public.current_organization_id());
create policy liquidity_forecast_scenarios_tenant_select on public.liquidity_forecast_scenarios for select to authenticated using (organization_id=public.current_organization_id());
create policy field_sync_batches_tenant_select on public.field_sync_batches for select to authenticated using (organization_id=public.current_organization_id());
create policy incident_timeline_events_tenant_select on public.incident_timeline_events for select to authenticated using (organization_id=public.current_organization_id());
create policy model_governance_reviews_tenant_select on public.model_governance_reviews for select to authenticated using (organization_id=public.current_organization_id());
create policy integration_marketplace_installations_tenant_select on public.integration_marketplace_installations for select to authenticated using (organization_id=public.current_organization_id());
create policy country_capability_profiles_tenant_select on public.country_capability_profiles for select to authenticated using (organization_id=public.current_organization_id());
create policy profitability_snapshots_tenant_select on public.profitability_snapshots for select to authenticated using (organization_id=public.current_organization_id());
create policy accessibility_audit_runs_tenant_select on public.accessibility_audit_runs for select to authenticated using (organization_id=public.current_organization_id());

do $$ declare table_name text; begin foreach table_name in array array[
  'capability_activation_runs','decision_recommendations','strategic_alerts','policy_design_versions','data_quality_issues',
  'liquidity_forecast_scenarios','field_sync_batches','incident_timeline_events','model_governance_reviews',
  'integration_marketplace_installations','country_capability_profiles','profitability_snapshots','accessibility_audit_runs'
] loop execute format('revoke insert,update,delete on public.%I from authenticated,anon',table_name);
  execute format('grant select on public.%I to authenticated',table_name); end loop; end $$;

create or replace function public.configure_next_evolution(requested_capability text,requested_config jsonb)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare org_id uuid:=public.current_organization_id(); actor_id uuid:=public.current_profile_id(); result_id uuid:=gen_random_uuid(); next_version integer;
begin
  perform private.require_administrator_aal2();
  if jsonb_typeof(requested_config)<>'object' then raise exception 'Configuración inválida.'; end if;
  if requested_capability='activation' then
    insert into public.capability_activation_runs(id,organization_id,capability_key,provider_key,environment,checklist,required_evidence,credential_reference,requested_by)
    values(result_id,org_id,requested_config->>'capabilityKey',requested_config->>'providerKey',requested_config->>'environment',requested_config->'checklist',requested_config->'requiredEvidence',requested_config->>'credentialReference',actor_id)
    on conflict (organization_id,capability_key,provider_key,environment) do update set checklist=excluded.checklist,required_evidence=excluded.required_evidence,
      credential_reference=excluded.credential_reference,status='draft',requested_by=actor_id,approved_by=null,updated_at=clock_timestamp() returning id into result_id;
  elsif requested_capability='policy' then
    select coalesce(max(version),0)+1 into next_version from public.policy_design_versions where organization_id=org_id and policy_key=requested_config->>'policyKey';
    insert into public.policy_design_versions(id,organization_id,policy_key,version,policy_type,visual_definition,compiled_definition,created_by)
    values(result_id,org_id,requested_config->>'policyKey',next_version,requested_config->>'policyType',requested_config->'visualDefinition',requested_config->'compiledDefinition',actor_id);
  elsif requested_capability='marketplace' then
    insert into public.integration_marketplace_installations(id,organization_id,integration_key,version,publisher_reference,manifest_reference,manifest_sha256,permissions,certification_profile,requested_by)
    values(result_id,org_id,requested_config->>'integrationKey',requested_config->>'version',requested_config->>'publisherReference',requested_config->>'manifestReference',requested_config->>'manifestSha256',
      array(select jsonb_array_elements_text(requested_config->'permissions')),requested_config->'certificationProfile',actor_id)
    on conflict (organization_id,integration_key,version) do update set permissions=excluded.permissions,certification_profile=excluded.certification_profile,status='requested',requested_by=actor_id,approved_by=null returning id into result_id;
  elsif requested_capability='country_profile' then
    select coalesce(max(version),0)+1 into next_version from public.country_capability_profiles where organization_id=org_id and country_code=requested_config->>'countryCode';
    insert into public.country_capability_profiles(id,organization_id,country_code,version,configuration,legal_evidence_reference,requested_by)
    values(result_id,org_id,requested_config->>'countryCode',next_version,requested_config->'configuration',requested_config->>'legalEvidenceReference',actor_id);
  else raise exception 'Capacidad no soportada.'; end if;
  return result_id;
end $$;

create or replace function public.request_next_evolution(requested_operation text,requested_payload jsonb,requested_idempotency_key text)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare org_id uuid:=public.current_organization_id(); actor_id uuid:=public.current_profile_id(); result_id uuid:=gen_random_uuid();
  request_digest text:=encode(digest(requested_payload::text,'sha256'),'hex'); stored public.idempotency_keys%rowtype; incident_org uuid; query_text text; query_result jsonb;
begin
  if jsonb_typeof(requested_payload)<>'object' or length(trim(requested_idempotency_key)) not between 8 and 200 then raise exception 'Solicitud inválida.'; end if;
  insert into public.idempotency_keys(organization_id,key,operation,request_hash,locked_at) values(org_id,requested_idempotency_key,'next:'||requested_operation,request_digest,clock_timestamp())
    on conflict on constraint idempotency_keys_organization_key_unique do nothing;
  select * into stored from public.idempotency_keys keys where keys.organization_id=org_id and keys.key=requested_idempotency_key for update;
  if stored.operation is distinct from 'next:'||requested_operation or stored.request_hash is distinct from request_digest then raise exception 'Clave idempotente incompatible.'; end if;
  if stored.completed_at is not null and stored.response_body ? 'resultId' then return (stored.response_body->>'resultId')::uuid; end if;
  if requested_operation='forecast' then
    insert into public.liquidity_forecast_scenarios(id,organization_id,name,base_currency,horizon_started_on,horizon_ended_on,assumptions,requested_by)
    values(result_id,org_id,requested_payload->>'name',requested_payload->>'baseCurrency',(requested_payload->>'from')::date,(requested_payload->>'to')::date,requested_payload->'assumptions',actor_id);
  elsif requested_operation='field_sync' then
    insert into public.field_sync_batches(id,organization_id,device_reference_hash,assigned_to,operation_count,payload_reference,payload_sha256)
    values(result_id,org_id,requested_payload->>'deviceReferenceHash',actor_id,(requested_payload->>'operationCount')::integer,requested_payload->>'payloadReference',requested_payload->>'payloadSha256')
    on conflict (organization_id,device_reference_hash,payload_sha256) do update set payload_reference=excluded.payload_reference returning id into result_id;
  elsif requested_operation='model_review' then
    perform private.require_administrator_aal2();
    insert into public.model_governance_reviews(id,organization_id,model_key,model_version,review_type,metrics,thresholds,findings,requested_by)
    values(result_id,org_id,requested_payload->>'modelKey',requested_payload->>'modelVersion',requested_payload->>'reviewType',requested_payload->'metrics',requested_payload->'thresholds',requested_payload->'findings',actor_id);
  elsif requested_operation='accessibility_audit' then
    insert into public.accessibility_audit_runs(id,organization_id,route,standard,assistive_technology,environment,release_id,requested_by)
    values(result_id,org_id,requested_payload->>'route',requested_payload->>'standard',requested_payload->>'assistiveTechnology',requested_payload->>'environment',requested_payload->>'releaseId',actor_id);
  elsif requested_operation='incident_event' then
    select organization_id into incident_org from public.security_operations_records where id=(requested_payload->>'incidentId')::uuid;
    if incident_org is distinct from org_id then raise exception 'Incidente fuera de organización.'; end if;
    insert into public.incident_timeline_events(organization_id,incident_id,event_type,detail,actor_id,evidence_reference)
    values(org_id,(requested_payload->>'incidentId')::uuid,requested_payload->>'eventType',requested_payload->'detail',actor_id,requested_payload->>'evidenceReference');
  elsif requested_operation='case_event' then
    select organization_id into incident_org from public.strategic_case_files where id=(requested_payload->>'caseId')::uuid;
    if incident_org is distinct from org_id then raise exception 'Caso fuera de organización.'; end if;
    insert into public.strategic_case_events(organization_id,case_id,event_type,detail,actor_id,provider_reference)
    values(org_id,(requested_payload->>'caseId')::uuid,requested_payload->>'eventType',requested_payload->'detail',actor_id,requested_payload->>'providerReference');
    if requested_payload ? 'status' then update public.strategic_case_files set status=requested_payload->>'status',updated_at=clock_timestamp() where id=(requested_payload->>'caseId')::uuid; end if;
  elsif requested_operation='alert_transition' then
    update public.strategic_alerts set status=case requested_payload->>'action' when 'acknowledge' then 'acknowledged' when 'resolve' then 'resolved' else status end,
      acknowledged_by=case when requested_payload->>'action'='acknowledge' then actor_id else acknowledged_by end,
      acknowledged_at=case when requested_payload->>'action'='acknowledge' then clock_timestamp() else acknowledged_at end,
      resolved_at=case when requested_payload->>'action'='resolve' then clock_timestamp() else resolved_at end
      where id=(requested_payload->>'alertId')::uuid and organization_id=org_id returning id into result_id;
    if not found then raise exception 'Alerta fuera de organización.'; end if;
  elsif requested_operation='recommendation_decision' then
    if requested_payload->>'decision' not in ('accept','reject') then raise exception 'Decisión inválida.'; end if;
    update public.decision_recommendations set status=case requested_payload->>'decision' when 'accept' then 'accepted' else 'rejected' end,
      reviewed_by=actor_id,reviewed_at=clock_timestamp() where id=(requested_payload->>'recommendationId')::uuid and organization_id=org_id and status='review' returning id into result_id;
    if not found then raise exception 'Recomendación fuera de organización.'; end if;
  elsif requested_operation='policy_submission' then
    perform private.require_administrator_aal2();
    update public.policy_design_versions set status='review',simulation_id=(requested_payload->>'simulationId')::uuid
      where id=(requested_payload->>'policyId')::uuid and organization_id=org_id and status='draft'
      and exists(select 1 from public.policy_simulation_runs simulation where simulation.id=(requested_payload->>'simulationId')::uuid and simulation.organization_id=org_id)
      returning id into result_id;
    if not found then raise exception 'Política o simulación fuera de organización.'; end if;
  elsif requested_operation='policy_publish' then
    perform private.require_administrator_aal2();
    update public.policy_design_versions set status='retired' where organization_id=org_id and policy_key=requested_payload->>'policyKey' and status='published';
    update public.policy_design_versions set status='published',published_at=clock_timestamp() where id=(requested_payload->>'policyId')::uuid and organization_id=org_id and status='approved' returning id into result_id;
    if not found then raise exception 'La política no está aprobada.'; end if;
  elsif requested_operation='country_activate' then
    perform private.require_administrator_aal2();
    update public.country_capability_profiles set status='retired' where organization_id=org_id and country_code=requested_payload->>'countryCode' and status='active';
    update public.country_capability_profiles set status='active' where id=(requested_payload->>'profileId')::uuid and organization_id=org_id and status='approved' returning id into result_id;
    if not found then raise exception 'El perfil país no está aprobado.'; end if;
  elsif requested_operation='natural_query' then
    query_text:=lower(trim(requested_payload->>'query'));
    if length(query_text) not between 5 and 500 then raise exception 'Consulta inválida.'; end if;
    if query_text~'(promesa|promise)' then query_result:=jsonb_build_object('intent','promise_risk','count',(select count(*) from public.strategic_case_files where organization_id=org_id and case_type='promise_risk' and status not in ('resolved','closed')),'filters',jsonb_build_object('caseType','promise_risk'));
    elsif query_text~'(vencid|overdue)' then query_result:=jsonb_build_object('intent','overdue_invoices','count',(select count(*) from public.invoices where organization_id=org_id and due_at<current_date and status in ('pending','promised')),'filters',jsonb_build_object('overdueOnly',true));
    elsif query_text~'(aprob|approval)' then query_result:=jsonb_build_object('intent','pending_approvals','count',(select count(*) from public.financial_strategy_records where organization_id=org_id and status='pending')+(select count(*) from public.privacy_security_controls where organization_id=org_id and status='pending'),'filters',jsonb_build_object('status','pending'));
    else query_result:=jsonb_build_object('intent','unsupported','count',0,'filters','{}'::jsonb); end if;
    insert into public.data_intelligence_records(id,organization_id,record_type,entity_type,entity_reference,payload,quality_score,status,source)
    values(result_id,org_id,'natural_language_query','workspace',encode(digest(query_text,'sha256'),'hex'),jsonb_build_object('query',query_text,'result',query_result,'dynamicSql',false),1,'review','deterministic-intent-parser');
  else raise exception 'Operación no soportada.'; end if;
  update public.idempotency_keys set response_status=201,response_body=jsonb_build_object('resultId',result_id),completed_at=clock_timestamp() where organization_id=org_id and key=requested_idempotency_key;
  return result_id;
end $$;

create or replace function public.decide_next_evolution(requested_type text,requested_id uuid,requested_decision text)
returns void language plpgsql security definer set search_path=public,private as $$
declare org_id uuid:=public.current_organization_id(); actor_id uuid:=public.current_profile_id(); requester uuid;
begin
  perform private.require_administrator_aal2(); if requested_decision not in ('approve','reject') then raise exception 'Decisión inválida.'; end if;
  if requested_type='activation' then select requested_by into requester from public.capability_activation_runs where id=requested_id and organization_id=org_id and status='evidence_review' for update;
    if requester is null or requester=actor_id then raise exception 'Se requiere aprobación separada.'; end if;
    update public.capability_activation_runs set status=case requested_decision when 'approve' then 'approved' else 'rejected' end,approved_by=case when requested_decision='approve' then actor_id end,updated_at=clock_timestamp() where id=requested_id;
  elsif requested_type='policy' then select policy.created_by into requester from public.policy_design_versions policy join public.policy_simulation_runs simulation on simulation.id=policy.simulation_id
    where policy.id=requested_id and policy.organization_id=org_id and policy.status='review' and simulation.status='completed' for update of policy;
    if requester is null or requester=actor_id then raise exception 'Se requiere aprobación separada.'; end if;
    update public.policy_design_versions set status=case requested_decision when 'approve' then 'approved' else 'rejected' end,approved_by=case when requested_decision='approve' then actor_id end where id=requested_id;
  elsif requested_type='model' then select requested_by into requester from public.model_governance_reviews where id=requested_id and organization_id=org_id and status='review' and evidence_reference is not null for update;
    if requester is null or requester=actor_id then raise exception 'Se requiere aprobación separada.'; end if;
    update public.model_governance_reviews set status=case requested_decision when 'approve' then 'approved' else 'rejected' end,approved_by=case when requested_decision='approve' then actor_id end where id=requested_id;
  elsif requested_type='marketplace' then select requested_by into requester from public.integration_marketplace_installations where id=requested_id and organization_id=org_id and status='review' for update;
    if requester is null or requester=actor_id then raise exception 'Se requiere aprobación separada.'; end if;
    update public.integration_marketplace_installations set status=case requested_decision when 'approve' then 'approved' else 'rejected' end,approved_by=case when requested_decision='approve' then actor_id end where id=requested_id;
  elsif requested_type='country' then select requested_by into requester from public.country_capability_profiles where id=requested_id and organization_id=org_id and status='review' for update;
    if requester is null or requester=actor_id then raise exception 'Se requiere aprobación separada.'; end if;
    update public.country_capability_profiles set status=case requested_decision when 'approve' then 'approved' else 'rejected' end,approved_by=case when requested_decision='approve' then actor_id end where id=requested_id;
  elsif requested_type='forecast' then select requested_by into requester from public.liquidity_forecast_scenarios where id=requested_id and organization_id=org_id and status='review' for update;
    if requester is null or requester=actor_id then raise exception 'Se requiere aprobación separada.'; end if;
    update public.liquidity_forecast_scenarios set status=case requested_decision when 'approve' then 'approved' else 'failed' end,approved_by=case when requested_decision='approve' then actor_id end where id=requested_id;
  else raise exception 'Tipo no soportado.'; end if;
end $$;

create or replace function public.next_evolution_console()
returns jsonb language sql stable security definer set search_path=public as $$
with approvals as (
  select item.id,'financial_strategy' type,item.record_type label,item.status,item.created_at,item.requested_by from public.financial_strategy_records item where item.organization_id=public.current_organization_id() and item.status='pending'
  union all select item.id,'privacy_security',item.control_type,item.status,item.created_at,item.requested_by from public.privacy_security_controls item where item.organization_id=public.current_organization_id() and item.status='pending'
  union all select item.id,'activation',item.capability_key,item.status,item.created_at,item.requested_by from public.capability_activation_runs item where item.organization_id=public.current_organization_id() and item.status='evidence_review'
  union all select item.id,'policy',item.policy_key,item.status,item.created_at,item.created_by from public.policy_design_versions item where item.organization_id=public.current_organization_id() and item.status='review'
  union all select item.id,'model',item.model_key,item.status,item.created_at,item.requested_by from public.model_governance_reviews item where item.organization_id=public.current_organization_id() and item.status='review'
  union all select item.id,'marketplace',item.integration_key,item.status,item.created_at,item.requested_by from public.integration_marketplace_installations item where item.organization_id=public.current_organization_id() and item.status='review'
  union all select item.id,'country',item.country_code,item.status,item.created_at,item.requested_by from public.country_capability_profiles item where item.organization_id=public.current_organization_id() and item.status='review'
  union all select item.id,'forecast',item.name,item.status,item.created_at,item.requested_by from public.liquidity_forecast_scenarios item where item.organization_id=public.current_organization_id() and item.status='review'
), executive as (select count(*) filter(where due_at<current_date and status in ('pending','promised')) overdue_count,
  coalesce(sum(outstanding_amount) filter(where due_at<current_date and status in ('pending','promised')),0) overdue_amount,
  count(*) filter(where status in ('pending','promised')) open_invoices from public.invoices where organization_id=public.current_organization_id())
select jsonb_build_object('computedAt',clock_timestamp(),
  'executive',(select jsonb_build_object('overdueCount',overdue_count,'overdueAmount',overdue_amount,'openInvoices',open_invoices,
    'openAlerts',(select count(*) from public.strategic_alerts where organization_id=public.current_organization_id() and status='open'),
    'pendingApprovals',(select count(*) from approvals),'openCases',(select count(*) from public.strategic_case_files where organization_id=public.current_organization_id() and status not in ('resolved','closed'))) from executive),
  'approvals',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',type,'label',label,'status',status,'createdAt',created_at,'requestedBy',requested_by) order by created_at) from approvals),'[]'),
  'cases',coalesce((select jsonb_agg(jsonb_build_object('id',item.id,'title',item.title,'type',item.case_type,'status',item.status,'riskScore',item.risk_score,'slaDueAt',item.sla_due_at,
    'events',(select count(*) from public.strategic_case_events event where event.case_id=item.id)) order by item.updated_at desc) from public.strategic_case_files item where item.organization_id=public.current_organization_id() and item.status not in ('closed')),'[]'),
  'activations',coalesce((select jsonb_agg(jsonb_build_object('id',item.id,'capabilityKey',item.capability_key,'providerKey',item.provider_key,'environment',item.environment,'status',item.status,'createdAt',item.created_at) order by item.created_at desc) from public.capability_activation_runs item where item.organization_id=public.current_organization_id()),'[]'),
  'recommendations',coalesce((select jsonb_agg(jsonb_build_object('id',item.id,'entityType',item.entity_type,'entityId',item.entity_id,'type',item.recommendation_type,'recommendation',item.recommendation,'confidence',item.confidence,'status',item.status,'evidence',item.evidence) order by item.generated_at desc) from public.decision_recommendations item where item.organization_id=public.current_organization_id() and item.status='review' limit 30),'[]'),
  'alerts',coalesce((select jsonb_agg(jsonb_build_object('id',item.id,'type',item.alert_type,'severity',item.severity,'title',item.title,'detail',item.detail,'status',item.status,'detectedAt',item.detected_at) order by item.detected_at desc) from public.strategic_alerts item where item.organization_id=public.current_organization_id() and item.status in ('open','acknowledged') limit 50),'[]'),
  'policies',coalesce((select jsonb_agg(jsonb_build_object('id',item.id,'key',item.policy_key,'version',item.version,'type',item.policy_type,'status',item.status,'createdAt',item.created_at) order by item.created_at desc) from public.policy_design_versions item where item.organization_id=public.current_organization_id() limit 30),'[]'),
  'quality',coalesce((select jsonb_agg(jsonb_build_object('id',item.id,'type',item.issue_type,'entityType',item.entity_type,'field',item.field_name,'severity',item.severity,'status',item.status,'detectedAt',item.detected_at) order by item.detected_at desc) from public.data_quality_issues item where item.organization_id=public.current_organization_id() and item.status in ('open','investigating') limit 40),'[]'),
  'forecasts',coalesce((select jsonb_agg(jsonb_build_object('id',item.id,'name',item.name,'currency',item.base_currency,'status',item.status,'lower',item.lower_bound,'expected',item.expected_amount,'upper',item.upper_bound,'confidence',item.confidence,'generatedAt',item.generated_at) order by item.created_at desc) from public.liquidity_forecast_scenarios item where item.organization_id=public.current_organization_id() limit 20),'[]'),
  'fieldSync',coalesce((select jsonb_agg(jsonb_build_object('id',item.id,'operationCount',item.operation_count,'status',item.status,'uploadedAt',item.uploaded_at) order by item.uploaded_at desc) from public.field_sync_batches item where item.organization_id=public.current_organization_id() limit 20),'[]'),
  'incidents',coalesce((select jsonb_agg(jsonb_build_object('id',incident.id,'type',incident.record_type,'severity',incident.severity,'title',incident.title,'status',incident.status,'events',(select count(*) from public.incident_timeline_events event where event.incident_id=incident.id)) order by incident.detected_at desc) from public.security_operations_records incident where incident.organization_id=public.current_organization_id() limit 20),'[]'),
  'models',coalesce((select jsonb_agg(jsonb_build_object('id',item.id,'key',item.model_key,'version',item.model_version,'type',item.review_type,'status',item.status,'createdAt',item.created_at) order by item.created_at desc) from public.model_governance_reviews item where item.organization_id=public.current_organization_id()),'[]'),
  'integrations',coalesce((select jsonb_agg(jsonb_build_object('id',item.id,'key',item.integration_key,'version',item.version,'permissions',item.permissions,'status',item.status) order by item.created_at desc) from public.integration_marketplace_installations item where item.organization_id=public.current_organization_id()),'[]'),
  'countries',coalesce((select jsonb_agg(jsonb_build_object('id',item.id,'countryCode',item.country_code,'version',item.version,'status',item.status,'configuration',item.configuration) order by item.created_at desc) from public.country_capability_profiles item where item.organization_id=public.current_organization_id()),'[]'),
  'profitability',coalesce((select jsonb_agg(jsonb_build_object('id',item.id,'dimensionType',item.dimension_type,'dimensionKey',item.dimension_key,'currency',item.currency,'recovered',item.recovered_amount,'cost',item.direct_cost+item.allocated_cost,'contribution',item.contribution_amount) order by item.period_ended_on desc) from public.profitability_snapshots item where item.organization_id=public.current_organization_id() limit 30),'[]'),
  'accessibilityAudits',coalesce((select jsonb_agg(jsonb_build_object('id',item.id,'route',item.route,'standard',item.standard,'technology',item.assistive_technology,'environment',item.environment,'status',item.status,'releaseId',item.release_id,'createdAt',item.created_at) order by item.created_at desc) from public.accessibility_audit_runs item where item.organization_id=public.current_organization_id() limit 30),'[]')
) $$;

create or replace function public.record_next_evolution_evidence(requested_organization_id uuid,requested_type text,requested_payload jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare result_id uuid:=gen_random_uuid();
begin
  if auth.role()<>'service_role' or jsonb_typeof(requested_payload)<>'object' then raise exception 'Acceso denegado.'; end if;
  if requested_type='activation' then update public.capability_activation_runs set status=case
      when requested_payload->>'status' in ('active','degraded') and status in ('approved','active','degraded') then requested_payload->>'status' else 'evidence_review' end,
      evidence_reference=requested_payload->>'evidenceReference',evidence_sha256=requested_payload->>'evidenceSha256',updated_at=clock_timestamp()
    where id=(requested_payload->>'runId')::uuid and organization_id=requested_organization_id returning id into result_id;
  elsif requested_type='field_sync' then update public.field_sync_batches set status=requested_payload->>'status',conflict_summary=requested_payload->'conflictSummary',applied_at=case when requested_payload->>'status'='applied' then clock_timestamp() end
    where id=(requested_payload->>'batchId')::uuid and organization_id=requested_organization_id returning id into result_id;
  elsif requested_type='profitability' then insert into public.profitability_snapshots(id,organization_id,period_started_on,period_ended_on,dimension_type,dimension_key,currency,recovered_amount,direct_cost,allocated_cost,source_references,evidence_sha256)
    values(result_id,requested_organization_id,(requested_payload->>'from')::date,(requested_payload->>'to')::date,requested_payload->>'dimensionType',requested_payload->>'dimensionKey',requested_payload->>'currency',(requested_payload->>'recoveredAmount')::numeric,(requested_payload->>'directCost')::numeric,(requested_payload->>'allocatedCost')::numeric,requested_payload->'sourceReferences',requested_payload->>'evidenceSha256');
  elsif requested_type='accessibility' then update public.accessibility_audit_runs set status=requested_payload->>'status',violations=requested_payload->'violations',evidence_reference=requested_payload->>'evidenceReference',evidence_sha256=requested_payload->>'evidenceSha256',completed_at=clock_timestamp()
    where id=(requested_payload->>'runId')::uuid and organization_id=requested_organization_id returning id into result_id;
  elsif requested_type='model' then update public.model_governance_reviews set evidence_reference=requested_payload->>'evidenceReference',metrics=requested_payload->'metrics',findings=requested_payload->'findings'
    where id=(requested_payload->>'reviewId')::uuid and organization_id=requested_organization_id returning id into result_id;
  elsif requested_type='marketplace' then update public.integration_marketplace_installations set status=case
      when requested_payload->>'status'='installed' and status='approved' then 'installed' else 'review' end,
      certification_profile=requested_payload->'certificationProfile'
    where id=(requested_payload->>'installationId')::uuid and organization_id=requested_organization_id returning id into result_id;
  elsif requested_type='data_quality' then insert into public.data_quality_issues(id,organization_id,issue_type,entity_type,entity_reference_hash,field_name,severity,evidence)
    values(result_id,requested_organization_id,requested_payload->>'issueType',requested_payload->>'entityType',requested_payload->>'entityReferenceHash',requested_payload->>'fieldName',requested_payload->>'severity',requested_payload->'evidence')
    on conflict (organization_id,issue_type,entity_type,entity_reference_hash,field_name) do update set severity=excluded.severity,evidence=excluded.evidence,status='open',detected_at=clock_timestamp() returning id into result_id;
  else raise exception 'Evidencia no soportada.'; end if;
  if not found then raise exception 'Registro fuera de organización.'; end if; return result_id;
end $$;

create or replace function public.run_next_evolution_automation(batch_limit integer default 25)
returns jsonb language plpgsql security definer set search_path=public as $$
declare scenario record; forecasts_processed integer:=0; alerts_created integer:=0; created_now integer:=0; recommendations_created integer:=0; quality_created integer:=0; base_amount numeric;
begin
  if auth.role()<>'service_role' then raise exception 'Acceso denegado.'; end if;
  for scenario in select * from public.liquidity_forecast_scenarios where status='queued' order by created_at for update skip locked limit greatest(1,least(batch_limit,100)) loop
    select coalesce(sum(outstanding_amount),0) into base_amount from public.invoices where organization_id=scenario.organization_id and due_at<=scenario.horizon_ended_on and issued_at<=scenario.horizon_ended_on and status in ('pending','promised');
    update public.liquidity_forecast_scenarios set status=case when base_amount>0 then 'review' else 'insufficient_evidence' end,
      lower_bound=round(base_amount*0.35,2),expected_amount=round(base_amount*0.55,2),upper_bound=round(base_amount*0.75,2),confidence=0.5,
      forecast=jsonb_build_object('method','bounded-scenario','causal',false,'baseOutstanding',base_amount,'assumptions',assumptions),generated_at=clock_timestamp() where id=scenario.id;
    forecasts_processed:=forecasts_processed+1;
  end loop;
  insert into public.strategic_alerts(organization_id,alert_type,severity,entity_type,entity_id,title,detail,deduplication_key)
  select organization_id,'sla_breach','high','case',id,'SLA de caso vencido','El caso requiere reasignación o resolución.',format('case-sla:%s',id)
  from public.strategic_case_files where sla_due_at<clock_timestamp() and status not in ('resolved','closed') on conflict (organization_id,deduplication_key) do nothing;
  get diagnostics alerts_created=row_count;
  insert into public.strategic_alerts(organization_id,alert_type,severity,entity_type,entity_id,title,detail,deduplication_key)
  select organization_id,'promise_risk','high','case',id,'Promesa en riesgo','El expediente requiere revisión humana antes del siguiente contacto.',format('promise-risk:%s',id)
  from public.strategic_case_files where case_type='promise_risk' and coalesce(risk_score,0)>=70 and status not in ('resolved','closed') on conflict (organization_id,deduplication_key) do nothing;
  get diagnostics created_now=row_count; alerts_created:=alerts_created+created_now;
  insert into public.strategic_alerts(organization_id,alert_type,severity,entity_type,entity_id,title,detail,deduplication_key)
  select organization_id,'privacy_expiry','high','privacy_control',id,'Control de privacidad próximo a vencer','Revise renovación o liberación documentada.',format('privacy-expiry:%s',id)
  from public.privacy_security_controls where status in ('approved','active') and expires_at between clock_timestamp() and clock_timestamp()+interval '7 days' on conflict (organization_id,deduplication_key) do nothing;
  get diagnostics created_now=row_count; alerts_created:=alerts_created+created_now;
  insert into public.strategic_alerts(organization_id,alert_type,severity,entity_type,entity_id,title,detail,deduplication_key)
  select organization_id,'connector_degraded','critical','connector',id,'Conector degradado','El proveedor requiere failover o suspensión controlada.',format('connector-degraded:%s',id)
  from public.communication_connector_references where status='degraded' on conflict (organization_id,deduplication_key) do nothing;
  get diagnostics created_now=row_count; alerts_created:=alerts_created+created_now;
  insert into public.strategic_alerts(organization_id,alert_type,severity,entity_type,entity_id,title,detail,deduplication_key)
  select organization_id,'security_incident',severity,'security_operation',id,'Incidente de seguridad abierto',title,format('security-open:%s',id)
  from public.security_operations_records where severity in ('high','critical') and status in ('open','triaged','investigating') on conflict (organization_id,deduplication_key) do nothing;
  get diagnostics created_now=row_count; alerts_created:=alerts_created+created_now;
  insert into public.decision_recommendations(organization_id,entity_type,entity_id,recommendation_type,recommendation,evidence,confidence,policy_references,model_version)
  select invoice.organization_id,'invoice',invoice.id,'next_best_action',jsonb_build_object('action','human_review','channel',case when client.email is not null then 'email' when client.phone is not null then 'phone' else 'manual' end,'reason','overdue_balance'),
    jsonb_build_array(jsonb_build_object('field','daysOverdue','value',current_date-invoice.due_at),jsonb_build_object('field','outstandingAmount','value',invoice.outstanding_amount)),0.7,array['contact-guardrails','human-review'],'deterministic-rules-v1'
  from public.invoices invoice join public.clients client on client.id=invoice.client_id where invoice.due_at<current_date and invoice.status in ('pending','promised') and not client.do_not_contact
    and not exists(select 1 from public.invoice_disputes dispute where dispute.invoice_id=invoice.id and dispute.status in ('open','under_review'))
  on conflict (organization_id,entity_type,entity_id,recommendation_type,status) do nothing;
  get diagnostics recommendations_created=row_count;
  insert into public.data_quality_issues(organization_id,issue_type,entity_type,entity_reference_hash,field_name,severity,evidence)
  select organization_id,'missing_field','client',encode(digest(id::text,'sha256'),'hex'),'contact_channel','medium',jsonb_build_object('missing',jsonb_build_array('email','phone'),'autofix',false)
  from public.clients where deleted_at is null and email is null and phone is null
  on conflict (organization_id,issue_type,entity_type,entity_reference_hash,field_name) do nothing;
  get diagnostics quality_created=row_count;
  update public.accessibility_audit_runs set status='insufficient_evidence',completed_at=clock_timestamp(),violations=jsonb_build_object('reason','external_assistive_technology_evidence_required') where status='queued';
  return jsonb_build_object('forecastsProcessed',forecasts_processed,'alertsCreated',alerts_created,'recommendationsCreated',recommendations_created,'qualityIssuesCreated',quality_created);
end $$;

revoke all on function public.configure_next_evolution(text,jsonb),public.request_next_evolution(text,jsonb,text),public.decide_next_evolution(text,uuid,text),public.next_evolution_console() from public,anon;
grant execute on function public.configure_next_evolution(text,jsonb),public.request_next_evolution(text,jsonb,text),public.decide_next_evolution(text,uuid,text),public.next_evolution_console() to authenticated;
revoke all on function public.record_next_evolution_evidence(uuid,text,jsonb),public.run_next_evolution_automation(integer) from public,anon,authenticated;
grant execute on function public.record_next_evolution_evidence(uuid,text,jsonb),public.run_next_evolution_automation(integer) to service_role;

insert into public.feature_flags(organization_id,key,enabled) values
  (null,'provider_activation_center_v1',false),(null,'unified_approvals_v1',false),(null,'next_best_action_v1',false),
  (null,'advanced_treasury_forecast_v1',false),(null,'model_governance_v1',false),(null,'continuous_accessibility_audits_v1',false)
on conflict (organization_id,key) do nothing;
