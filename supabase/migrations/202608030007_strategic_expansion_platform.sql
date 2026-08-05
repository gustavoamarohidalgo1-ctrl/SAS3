-- migration-mode: expand
-- description: Casos estratégicos, comunicaciones, tesorería, grafo, seguridad, operación de producto y accesibilidad autoritativa.

create table public.strategic_case_files (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid references public.clients(id) on delete restrict,
  case_type text not null check (case_type in ('complex_collection','promise_risk','balance_confirmation','three_way_match')),
  title text not null check (length(trim(title)) between 3 and 180),
  status text not null default 'open' check (status in ('open','investigating','waiting_external','resolved','closed')),
  risk_score smallint check (risk_score is null or risk_score between 0 and 100),
  participants jsonb not null default '[]'::jsonb check (jsonb_typeof(participants)='array'),
  evidence_links jsonb not null default '[]'::jsonb check (jsonb_typeof(evidence_links)='array'),
  assigned_to uuid references public.profiles(id), sla_due_at timestamptz,
  created_by uuid not null references public.profiles(id), created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create table public.strategic_case_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  case_id uuid not null references public.strategic_case_files(id) on delete cascade,
  event_type text not null check (event_type in ('created','assigned','evidence_added','contacted','commitment','status_changed','note')),
  detail jsonb not null check (jsonb_typeof(detail)='object'), actor_id uuid references public.profiles(id),
  provider_reference text, occurred_at timestamptz not null default clock_timestamp()
);
create table public.relationship_graph_edges (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  from_type text not null check (from_type in ('client','company','contact','phone','email','representative')),
  from_key_hash text not null check (from_key_hash~'^[0-9a-f]{64}$'),
  to_type text not null check (to_type in ('client','company','contact','phone','email','representative')),
  to_key_hash text not null check (to_key_hash~'^[0-9a-f]{64}$'), relation_type text not null,
  confidence numeric(6,5) not null check (confidence between 0 and 1),
  source_references jsonb not null check (jsonb_typeof(source_references)='array'), status text not null default 'candidate'
    check (status in ('candidate','confirmed','rejected','expired')), reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz, created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,from_type,from_key_hash,to_type,to_key_hash,relation_type)
);
create table public.field_collection_visits (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete restrict, case_id uuid references public.strategic_case_files(id) on delete set null,
  assigned_to uuid not null references public.profiles(id), scheduled_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled','en_route','completed','cancelled','failed')),
  location_grid text check (location_grid is null or length(location_grid) between 4 and 20),
  evidence_reference text, evidence_sha256 text check (evidence_sha256 is null or evidence_sha256~'^[0-9a-f]{64}$'),
  outcome text, created_at timestamptz not null default clock_timestamp()
);
create table public.communication_connector_references (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  connector_type text not null check (connector_type in ('voice','email','calendar')),
  provider_key text not null, provider_reference text not null, credential_reference text not null
    check (credential_reference !~* '(secret|bearer|token=|password)'),
  capabilities text[] not null, status text not null default 'sandbox' check (status in ('sandbox','validating','active','degraded','revoked')),
  created_by uuid not null references public.profiles(id), created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,connector_type,provider_key)
);
create table public.communication_artifacts (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete restrict, case_id uuid references public.strategic_case_files(id) on delete set null,
  artifact_type text not null check (artifact_type in ('call_transcript','email_thread','calendar_commitment','payment_qr')),
  provider_reference text not null, redacted_summary text not null check (length(redacted_summary)<=4000),
  object_reference text, artifact_sha256 text check (artifact_sha256 is null or artifact_sha256~'^[0-9a-f]{64}$'),
  consent_reference text, status text not null default 'received' check (status in ('received','processing','review','approved','rejected','expired')),
  occurred_at timestamptz not null, created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,artifact_type,provider_reference)
);
create table public.communication_quality_reviews (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  artifact_id uuid not null references public.communication_artifacts(id) on delete cascade,
  clarity_score smallint not null check (clarity_score between 0 and 100), tone_score smallint not null check (tone_score between 0 and 100),
  compliance_score smallint not null check (compliance_score between 0 and 100), findings jsonb not null check (jsonb_typeof(findings)='array'),
  human_review_required boolean not null default true, reviewed_by uuid references public.profiles(id), reviewed_at timestamptz,
  model_version text, created_at timestamptz not null default clock_timestamp(), unique (artifact_id)
);
create table public.financial_strategy_records (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  record_type text not null check (record_type in ('treasury_exposure','receivable_offset','guarantee','charge_policy','credit_limit_review','balance_confirmation','three_way_match')),
  entity_type text not null, entity_id uuid, amount numeric(18,4), currency text, configuration jsonb not null check (jsonb_typeof(configuration)='object'),
  status text not null default 'pending' check (status in ('draft','pending','approved','rejected','processing','completed','failed','expired')),
  requested_by uuid not null references public.profiles(id), approved_by uuid references public.profiles(id),
  effective_from timestamptz, effective_to timestamptz, created_at timestamptz not null default clock_timestamp(),
  check (approved_by is null or approved_by<>requested_by), check (effective_to is null or effective_from is null or effective_to>effective_from)
);
create table public.data_intelligence_records (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  record_type text not null check (record_type in ('lineage','entity_resolution','freshness','model_quality','executive_narrative','natural_language_query')),
  entity_type text not null, entity_reference text not null, payload jsonb not null check (jsonb_typeof(payload)='object'),
  quality_score numeric(6,5) check (quality_score is null or quality_score between 0 and 1),
  status text not null default 'candidate' check (status in ('candidate','review','certified','rejected','stale','suppressed')),
  source text not null, generated_at timestamptz not null default clock_timestamp(), reviewed_by uuid references public.profiles(id), reviewed_at timestamptz
);
create table public.policy_simulation_runs (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  policy_type text not null check (policy_type in ('collection','credit','contact','interest','security','retention')),
  policy_key text not null, proposed_configuration jsonb not null check (jsonb_typeof(proposed_configuration)='object'),
  sample_started_on date not null, sample_ended_on date not null, status text not null default 'queued'
    check (status in ('queued','running','completed','failed','insufficient_evidence')),
  metrics jsonb, findings jsonb, requested_by uuid not null references public.profiles(id),
  completed_at timestamptz, created_at timestamptz not null default clock_timestamp(), check (sample_started_on<=sample_ended_on)
);
create table public.privacy_security_controls (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  control_type text not null check (control_type in ('legal_hold','ediscovery','tokenization','dynamic_masking','high_volume_access')),
  target_type text not null, target_reference text not null, configuration jsonb not null check (jsonb_typeof(configuration)='object'),
  status text not null default 'pending' check (status in ('draft','pending','approved','active','rejected','released','expired')),
  requested_by uuid not null references public.profiles(id), approved_by uuid references public.profiles(id),
  expires_at timestamptz, created_at timestamptz not null default clock_timestamp(),
  check (approved_by is null or approved_by<>requested_by)
);
create table public.security_operations_records (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  record_type text not null check (record_type in ('exfiltration_signal','vulnerability','incident_room','policy_validation')),
  severity text not null check (severity in ('low','medium','high','critical')), title text not null,
  details jsonb not null check (jsonb_typeof(details)='object'), status text not null default 'open'
    check (status in ('open','triaged','investigating','mitigated','closed','accepted_risk')),
  assigned_to uuid references public.profiles(id), evidence_reference text, detected_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz
);
create table public.workforce_operation_plans (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  plan_type text not null check (plan_type in ('capacity','shift','routing','service_objective')),
  name text not null, segment_key text not null, period_started_on date not null, period_ended_on date not null,
  configuration jsonb not null check (jsonb_typeof(configuration)='object'), status text not null default 'draft'
    check (status in ('draft','review','active','retired')), created_by uuid not null references public.profiles(id),
  approved_by uuid references public.profiles(id), created_at timestamptz not null default clock_timestamp(),
  check (period_started_on<=period_ended_on), check (approved_by is null or approved_by<>created_by)
);
create table public.product_evolution_records (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  record_type text not null check (record_type in ('feature_usage','feedback','country_config','maintenance','tenant_migration','chaos','release_comparison')),
  record_key text not null, configuration jsonb not null check (jsonb_typeof(configuration)='object'),
  status text not null default 'draft' check (status in ('draft','scheduled','running','review','approved','completed','failed','cancelled')),
  scheduled_at timestamptz, evidence_reference text, evidence_sha256 text check (evidence_sha256 is null or evidence_sha256~'^[0-9a-f]{64}$'),
  created_by uuid not null references public.profiles(id), created_at timestamptz not null default clock_timestamp(),
  unique (organization_id,record_type,record_key)
);
create table public.accessibility_preference_profiles (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null, mode text not null default 'aa' check (mode in ('aa','aaa','custom')),
  font_scale smallint not null default 100 check (font_scale between 80 and 200), high_contrast boolean not null default false,
  reduced_motion boolean not null default false, enhanced_focus boolean not null default false,
  dyslexia_friendly boolean not null default false, screen_reader_optimization boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(), primary key (organization_id,profile_id),
  foreign key (profile_id,organization_id) references public.profiles(id,organization_id) on delete cascade
);

create index strategic_case_queue_idx on public.strategic_case_files(organization_id,status,risk_score desc,sla_due_at);
create index strategic_case_timeline_idx on public.strategic_case_events(case_id,occurred_at desc);
create index field_visit_schedule_idx on public.field_collection_visits(organization_id,status,scheduled_at);
create index financial_strategy_queue_idx on public.financial_strategy_records(organization_id,status,record_type,created_at);
create index policy_simulation_queue_idx on public.policy_simulation_runs(status,created_at);
create index security_operations_queue_idx on public.security_operations_records(organization_id,status,severity,detected_at);

alter table public.strategic_case_files enable row level security; alter table public.strategic_case_events enable row level security;
alter table public.relationship_graph_edges enable row level security; alter table public.field_collection_visits enable row level security;
alter table public.communication_connector_references enable row level security; alter table public.communication_artifacts enable row level security;
alter table public.communication_quality_reviews enable row level security; alter table public.financial_strategy_records enable row level security;
alter table public.data_intelligence_records enable row level security; alter table public.policy_simulation_runs enable row level security;
alter table public.privacy_security_controls enable row level security; alter table public.security_operations_records enable row level security;
alter table public.workforce_operation_plans enable row level security; alter table public.product_evolution_records enable row level security;
alter table public.accessibility_preference_profiles enable row level security;

create policy strategic_case_files_tenant_select on public.strategic_case_files for select to authenticated using (organization_id=public.current_organization_id());
create policy strategic_case_events_tenant_select on public.strategic_case_events for select to authenticated using (organization_id=public.current_organization_id());
create policy relationship_graph_edges_tenant_select on public.relationship_graph_edges for select to authenticated using (organization_id=public.current_organization_id());
create policy field_collection_visits_tenant_select on public.field_collection_visits for select to authenticated using (organization_id=public.current_organization_id());
create policy communication_connector_references_tenant_select on public.communication_connector_references for select to authenticated using (organization_id=public.current_organization_id());
create policy communication_artifacts_tenant_select on public.communication_artifacts for select to authenticated using (organization_id=public.current_organization_id());
create policy communication_quality_reviews_tenant_select on public.communication_quality_reviews for select to authenticated using (organization_id=public.current_organization_id());
create policy financial_strategy_records_tenant_select on public.financial_strategy_records for select to authenticated using (organization_id=public.current_organization_id());
create policy data_intelligence_records_tenant_select on public.data_intelligence_records for select to authenticated using (organization_id=public.current_organization_id());
create policy policy_simulation_runs_tenant_select on public.policy_simulation_runs for select to authenticated using (organization_id=public.current_organization_id());
create policy privacy_security_controls_tenant_select on public.privacy_security_controls for select to authenticated using (organization_id=public.current_organization_id());
create policy security_operations_records_tenant_select on public.security_operations_records for select to authenticated using (organization_id=public.current_organization_id());
create policy workforce_operation_plans_tenant_select on public.workforce_operation_plans for select to authenticated using (organization_id=public.current_organization_id());
create policy product_evolution_records_tenant_select on public.product_evolution_records for select to authenticated using (organization_id=public.current_organization_id());
create policy accessibility_preference_profiles_tenant_select on public.accessibility_preference_profiles for select to authenticated using (organization_id=public.current_organization_id());

do $$ declare table_name text; begin foreach table_name in array array[
  'strategic_case_files','strategic_case_events','relationship_graph_edges','field_collection_visits',
  'communication_connector_references','communication_artifacts','communication_quality_reviews','financial_strategy_records',
  'data_intelligence_records','policy_simulation_runs','privacy_security_controls','security_operations_records',
  'workforce_operation_plans','product_evolution_records','accessibility_preference_profiles'
] loop execute format('revoke insert,update,delete on public.%I from authenticated,anon',table_name);
  execute format('grant select on public.%I to authenticated',table_name); end loop; end $$;

create or replace function public.configure_strategic_capability(requested_capability text,requested_config jsonb)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare org_id uuid:=public.current_organization_id(); actor_id uuid:=public.current_profile_id(); result_id uuid:=gen_random_uuid();
begin
  if jsonb_typeof(requested_config)<>'object' then raise exception 'La configuración debe ser un objeto.'; end if;
  if requested_capability='case' then
    insert into public.strategic_case_files(id,organization_id,client_id,case_type,title,risk_score,participants,evidence_links,assigned_to,sla_due_at,created_by)
    values(result_id,org_id,(requested_config->>'clientId')::uuid,requested_config->>'caseType',requested_config->>'title',
      (requested_config->>'riskScore')::smallint,coalesce(requested_config->'participants','[]'),coalesce(requested_config->'evidenceLinks','[]'),
      coalesce((requested_config->>'assignedTo')::uuid,actor_id),(requested_config->>'slaDueAt')::timestamptz,actor_id);
    insert into public.strategic_case_events(organization_id,case_id,event_type,detail,actor_id)
    values(org_id,result_id,'created',jsonb_build_object('title',requested_config->>'title'),actor_id);
  elsif requested_capability='relationship' then
    insert into public.relationship_graph_edges(id,organization_id,from_type,from_key_hash,to_type,to_key_hash,relation_type,confidence,source_references)
    values(result_id,org_id,requested_config->>'fromType',requested_config->>'fromKeyHash',requested_config->>'toType',
      requested_config->>'toKeyHash',requested_config->>'relationType',(requested_config->>'confidence')::numeric,requested_config->'sourceReferences')
    on conflict (organization_id,from_type,from_key_hash,to_type,to_key_hash,relation_type) do update set
      confidence=excluded.confidence,source_references=excluded.source_references,status='candidate' returning id into result_id;
  elsif requested_capability='communication_connector' then
    perform private.require_administrator_aal2();
    if requested_config->>'credentialReference' ~* '(secret|bearer|token=|password)' then raise exception 'Use una referencia de credencial.'; end if;
    insert into public.communication_connector_references(id,organization_id,connector_type,provider_key,provider_reference,credential_reference,capabilities,created_by)
    values(result_id,org_id,requested_config->>'connectorType',requested_config->>'providerKey',requested_config->>'providerReference',
      requested_config->>'credentialReference',array(select jsonb_array_elements_text(requested_config->'capabilities')),actor_id)
    on conflict (organization_id,connector_type,provider_key) do update set provider_reference=excluded.provider_reference,
      credential_reference=excluded.credential_reference,capabilities=excluded.capabilities,status='sandbox' returning id into result_id;
  elsif requested_capability='workforce_plan' then
    insert into public.workforce_operation_plans(id,organization_id,plan_type,name,segment_key,period_started_on,period_ended_on,configuration,created_by)
    values(result_id,org_id,requested_config->>'planType',requested_config->>'name',requested_config->>'segmentKey',
      (requested_config->>'from')::date,(requested_config->>'to')::date,requested_config->'configuration',actor_id);
  elsif requested_capability='product_record' then
    insert into public.product_evolution_records(id,organization_id,record_type,record_key,configuration,status,scheduled_at,created_by)
    values(result_id,org_id,requested_config->>'recordType',requested_config->>'recordKey',requested_config->'configuration',
      coalesce(requested_config->>'status','draft'),(requested_config->>'scheduledAt')::timestamptz,actor_id)
    on conflict (organization_id,record_type,record_key) do update set configuration=excluded.configuration,
      status=excluded.status,scheduled_at=excluded.scheduled_at returning id into result_id;
  elsif requested_capability='accessibility' then
    insert into public.accessibility_preference_profiles(organization_id,profile_id,mode,font_scale,high_contrast,reduced_motion,enhanced_focus,dyslexia_friendly,screen_reader_optimization)
    values(org_id,actor_id,requested_config->>'mode',(requested_config->>'fontScale')::smallint,
      coalesce((requested_config->>'highContrast')::boolean,false),coalesce((requested_config->>'reducedMotion')::boolean,false),
      coalesce((requested_config->>'enhancedFocus')::boolean,false),coalesce((requested_config->>'dyslexiaFriendly')::boolean,false),
      coalesce((requested_config->>'screenReaderOptimization')::boolean,false))
    on conflict (organization_id,profile_id) do update set mode=excluded.mode,font_scale=excluded.font_scale,
      high_contrast=excluded.high_contrast,reduced_motion=excluded.reduced_motion,enhanced_focus=excluded.enhanced_focus,
      dyslexia_friendly=excluded.dyslexia_friendly,screen_reader_optimization=excluded.screen_reader_optimization,updated_at=clock_timestamp();
    result_id:=actor_id;
  else raise exception 'Capacidad estratégica no soportada.'; end if;
  return result_id;
end $$;

create or replace function public.request_strategic_operation(requested_operation text,requested_payload jsonb,requested_idempotency_key text)
returns uuid language plpgsql security definer set search_path=public,private as $$
declare
  org_id uuid:=public.current_organization_id(); actor_id uuid:=public.current_profile_id(); result_id uuid:=gen_random_uuid();
  request_digest text:=encode(digest(requested_payload::text,'sha256'),'hex'); stored public.idempotency_keys%rowtype;
begin
  if jsonb_typeof(requested_payload)<>'object' or length(trim(requested_idempotency_key)) not between 8 and 200 then raise exception 'Solicitud inválida.'; end if;
  insert into public.idempotency_keys(organization_id,key,operation,request_hash,locked_at)
  values(org_id,requested_idempotency_key,'strategic:'||requested_operation,request_digest,clock_timestamp())
  on conflict on constraint idempotency_keys_organization_key_unique do nothing;
  select * into stored from public.idempotency_keys keys where keys.organization_id=org_id and keys.key=requested_idempotency_key for update;
  if stored.operation is distinct from 'strategic:'||requested_operation or stored.request_hash is distinct from request_digest then
    raise exception 'La clave de idempotencia ya pertenece a otra solicitud.';
  end if;
  if stored.completed_at is not null and stored.response_body ? 'resultId' then
    return (stored.response_body->>'resultId')::uuid;
  end if;
  if requested_operation='field_visit' then
    insert into public.field_collection_visits(id,organization_id,client_id,case_id,assigned_to,scheduled_at)
    values(result_id,org_id,(requested_payload->>'clientId')::uuid,(requested_payload->>'caseId')::uuid,
      coalesce((requested_payload->>'assignedTo')::uuid,actor_id),(requested_payload->>'scheduledAt')::timestamptz);
  elsif requested_operation='financial_strategy' then
    insert into public.financial_strategy_records(id,organization_id,record_type,entity_type,entity_id,amount,currency,configuration,requested_by,effective_from,effective_to)
    values(result_id,org_id,requested_payload->>'recordType',requested_payload->>'entityType',(requested_payload->>'entityId')::uuid,
      (requested_payload->>'amount')::numeric,requested_payload->>'currency',requested_payload->'configuration',actor_id,
      (requested_payload->>'effectiveFrom')::timestamptz,(requested_payload->>'effectiveTo')::timestamptz);
  elsif requested_operation='policy_simulation' then
    insert into public.policy_simulation_runs(id,organization_id,policy_type,policy_key,proposed_configuration,sample_started_on,sample_ended_on,requested_by)
    values(result_id,org_id,requested_payload->>'policyType',requested_payload->>'policyKey',requested_payload->'configuration',
      (requested_payload->>'from')::date,(requested_payload->>'to')::date,actor_id);
  elsif requested_operation='privacy_security' then
    if requested_payload->>'controlType' in ('legal_hold','ediscovery','tokenization','dynamic_masking','high_volume_access') then
      perform private.require_administrator_aal2();
    end if;
    insert into public.privacy_security_controls(id,organization_id,control_type,target_type,target_reference,configuration,requested_by,expires_at)
    values(result_id,org_id,requested_payload->>'controlType',requested_payload->>'targetType',requested_payload->>'targetReference',
      requested_payload->'configuration',actor_id,(requested_payload->>'expiresAt')::timestamptz);
  elsif requested_operation='security_operation' then
    insert into public.security_operations_records(id,organization_id,record_type,severity,title,details,assigned_to)
    values(result_id,org_id,requested_payload->>'recordType',requested_payload->>'severity',requested_payload->>'title',requested_payload->'details',actor_id);
  else raise exception 'Operación estratégica no soportada.'; end if;
  update public.idempotency_keys set response_status=201,response_body=jsonb_build_object('resultId',result_id),
    completed_at=clock_timestamp() where organization_id=org_id and key=requested_idempotency_key;
  return result_id;
end $$;

create or replace function public.decide_strategic_request(requested_type text,requested_id uuid,requested_decision text)
returns void language plpgsql security definer set search_path=public,private as $$
declare org_id uuid:=public.current_organization_id(); actor_id uuid:=public.current_profile_id(); requester uuid;
begin
  perform private.require_administrator_aal2();
  if requested_decision not in ('approve','reject') then raise exception 'Decisión inválida.'; end if;
  if requested_type='financial' then
    select requested_by into requester from public.financial_strategy_records where id=requested_id and organization_id=org_id and status='pending' for update;
    if requester is null or requester=actor_id then raise exception 'Se requiere aprobación separada.'; end if;
    update public.financial_strategy_records set status=case requested_decision when 'approve' then 'approved' else 'rejected' end,
      approved_by=case when requested_decision='approve' then actor_id end where id=requested_id;
  elsif requested_type='privacy_security' then
    select requested_by into requester from public.privacy_security_controls where id=requested_id and organization_id=org_id and status='pending' for update;
    if requester is null or requester=actor_id then raise exception 'Se requiere aprobación separada.'; end if;
    update public.privacy_security_controls set status=case requested_decision when 'approve' then 'approved' else 'rejected' end,
      approved_by=case when requested_decision='approve' then actor_id end where id=requested_id;
  else raise exception 'Tipo de decisión no soportado.'; end if;
end $$;

create or replace function public.strategic_expansion_console()
returns jsonb language sql stable security definer set search_path=public as $$
select jsonb_build_object(
  'computedAt',clock_timestamp(),
  'cases',coalesce((select jsonb_agg(jsonb_build_object('id',id,'clientId',client_id,'type',case_type,'title',title,'status',status,'riskScore',risk_score,'slaDueAt',sla_due_at) order by risk_score desc nulls last,created_at desc) from public.strategic_case_files where organization_id=public.current_organization_id() and status not in ('resolved','closed')),'[]'),
  'relationships',coalesce((select jsonb_agg(jsonb_build_object('id',id,'fromType',from_type,'toType',to_type,'relationType',relation_type,'confidence',confidence,'status',status) order by created_at desc) from public.relationship_graph_edges where organization_id=public.current_organization_id() limit 30),'[]'),
  'visits',coalesce((select jsonb_agg(jsonb_build_object('id',id,'clientId',client_id,'status',status,'scheduledAt',scheduled_at,'assignedTo',assigned_to) order by scheduled_at) from public.field_collection_visits where organization_id=public.current_organization_id() and status in ('scheduled','en_route')),'[]'),
  'connectors',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',connector_type,'providerKey',provider_key,'capabilities',capabilities,'status',status)) from public.communication_connector_references where organization_id=public.current_organization_id()),'[]'),
  'communications',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',artifact_type,'clientId',client_id,'summary',redacted_summary,'status',status,'occurredAt',occurred_at) order by occurred_at desc) from public.communication_artifacts where organization_id=public.current_organization_id() limit 30),'[]'),
  'financial',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',record_type,'entityType',entity_type,'amount',amount,'currency',currency,'status',status,'createdAt',created_at) order by created_at desc) from public.financial_strategy_records where organization_id=public.current_organization_id() limit 30),'[]'),
  'intelligence',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',record_type,'entityType',entity_type,'reference',entity_reference,'qualityScore',quality_score,'status',status,'payload',payload,'generatedAt',generated_at) order by generated_at desc) from public.data_intelligence_records where organization_id=public.current_organization_id() limit 40),'[]'),
  'simulations',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',policy_type,'key',policy_key,'status',status,'metrics',metrics,'findings',findings,'createdAt',created_at) order by created_at desc) from public.policy_simulation_runs where organization_id=public.current_organization_id() limit 20),'[]'),
  'privacyControls',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',control_type,'targetType',target_type,'status',status,'expiresAt',expires_at,'createdAt',created_at) order by created_at desc) from public.privacy_security_controls where organization_id=public.current_organization_id() limit 30),'[]'),
  'securityOperations',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',record_type,'severity',severity,'title',title,'status',status,'detectedAt',detected_at) order by detected_at desc) from public.security_operations_records where organization_id=public.current_organization_id() limit 30),'[]'),
  'workforcePlans',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',plan_type,'name',name,'segment',segment_key,'status',status,'configuration',configuration) order by created_at desc) from public.workforce_operation_plans where organization_id=public.current_organization_id()),'[]'),
  'productRecords',coalesce((select jsonb_agg(jsonb_build_object('id',id,'type',record_type,'key',record_key,'status',status,'configuration',configuration,'scheduledAt',scheduled_at) order by created_at desc) from public.product_evolution_records where organization_id=public.current_organization_id()),'[]'),
  'accessibility',(select jsonb_build_object('mode',mode,'fontScale',font_scale,'highContrast',high_contrast,'reducedMotion',reduced_motion,'enhancedFocus',enhanced_focus,'dyslexiaFriendly',dyslexia_friendly,'screenReaderOptimization',screen_reader_optimization) from public.accessibility_preference_profiles where organization_id=public.current_organization_id() and profile_id=public.current_profile_id())
) $$;

create or replace function public.record_strategic_evidence(requested_organization_id uuid,requested_type text,requested_payload jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare result_id uuid:=gen_random_uuid(); client_org uuid;
begin
  if auth.role()<>'service_role' or jsonb_typeof(requested_payload)<>'object' then raise exception 'Acceso denegado.'; end if;
  if requested_type='communication' then
    select organization_id into client_org from public.clients where id=(requested_payload->>'clientId')::uuid;
    if client_org is distinct from requested_organization_id then raise exception 'Cliente fuera de organización.'; end if;
    insert into public.communication_artifacts(id,organization_id,client_id,case_id,artifact_type,provider_reference,redacted_summary,object_reference,artifact_sha256,consent_reference,status,occurred_at)
    values(result_id,requested_organization_id,(requested_payload->>'clientId')::uuid,(requested_payload->>'caseId')::uuid,
      requested_payload->>'artifactType',requested_payload->>'providerReference',requested_payload->>'redactedSummary',requested_payload->>'objectReference',
      requested_payload->>'artifactSha256',requested_payload->>'consentReference',coalesce(requested_payload->>'status','received'),(requested_payload->>'occurredAt')::timestamptz);
  elsif requested_type='communication_quality' then
    insert into public.communication_quality_reviews(id,organization_id,artifact_id,clarity_score,tone_score,compliance_score,findings,human_review_required,model_version)
    select result_id,requested_organization_id,artifact.id,(requested_payload->>'clarityScore')::smallint,(requested_payload->>'toneScore')::smallint,
      (requested_payload->>'complianceScore')::smallint,requested_payload->'findings',coalesce((requested_payload->>'humanReviewRequired')::boolean,true),requested_payload->>'modelVersion'
    from public.communication_artifacts artifact where artifact.id=(requested_payload->>'artifactId')::uuid and artifact.organization_id=requested_organization_id;
    if not found then raise exception 'Artefacto fuera de organización.'; end if;
  elsif requested_type='intelligence' then
    insert into public.data_intelligence_records(id,organization_id,record_type,entity_type,entity_reference,payload,quality_score,status,source)
    values(result_id,requested_organization_id,requested_payload->>'recordType',requested_payload->>'entityType',requested_payload->>'entityReference',
      requested_payload->'payload',(requested_payload->>'qualityScore')::numeric,coalesce(requested_payload->>'status','review'),requested_payload->>'source');
  elsif requested_type='product_evidence' then
    update public.product_evolution_records set status=requested_payload->>'status',evidence_reference=requested_payload->>'evidenceReference',
      evidence_sha256=requested_payload->>'evidenceSha256' where id=(requested_payload->>'recordId')::uuid and organization_id=requested_organization_id returning id into result_id;
    if not found then raise exception 'Registro fuera de organización.'; end if;
  else raise exception 'Tipo de evidencia no soportado.'; end if;
  return result_id;
end $$;

create or replace function public.run_strategic_expansion_automation(batch_limit integer default 20)
returns jsonb language plpgsql security definer set search_path=public as $$
declare simulation record; simulations_processed integer:=0; duplicates_found integer:=0; org record; overdue_count integer; overdue_amount numeric;
begin
  if auth.role()<>'service_role' then raise exception 'Acceso denegado.'; end if;
  for simulation in select * from public.policy_simulation_runs where status='queued' order by created_at for update skip locked limit greatest(1,least(batch_limit,100)) loop
    update public.policy_simulation_runs set status='running' where id=simulation.id;
    select count(*),coalesce(sum(outstanding_amount),0) into overdue_count,overdue_amount from public.invoices
      where organization_id=simulation.organization_id and due_at between simulation.sample_started_on and simulation.sample_ended_on and status in ('pending','promised');
    update public.policy_simulation_runs set status=case when overdue_count>0 then 'completed' else 'insufficient_evidence' end,
      metrics=jsonb_build_object('eligibleInvoices',overdue_count,'historicalOutstanding',overdue_amount,'causal',false),
      findings=jsonb_build_array('Resultado histórico; requiere experimento controlado antes de publicar.'),completed_at=clock_timestamp() where id=simulation.id;
    simulations_processed:=simulations_processed+1;
  end loop;
  for org in select organization_id,entity_key,count(distinct client_id) as duplicate_count,
      array_agg(distinct client_id order by client_id) ids from (
      select organization_id,id client_id,'email:'||lower(trim(email)) entity_key from public.clients where deleted_at is null and email is not null and length(trim(email))>3
      union all select organization_id,id,'phone:'||regexp_replace(phone,'[^0-9]','','g') from public.clients where deleted_at is null and phone is not null and length(regexp_replace(phone,'[^0-9]','','g'))>=7
      union all select contact.organization_id,contact.client_id,'email:'||lower(trim(contact.email)) from public.client_contacts contact where contact.email is not null and length(trim(contact.email))>3
      union all select contact.organization_id,contact.client_id,'phone:'||regexp_replace(contact.phone,'[^0-9]','','g') from public.client_contacts contact where contact.phone is not null and length(regexp_replace(contact.phone,'[^0-9]','','g'))>=7
    ) candidates group by organization_id,entity_key having count(distinct client_id)>1 loop
    if not exists(select 1 from public.data_intelligence_records intelligence where intelligence.organization_id=org.organization_id
      and intelligence.record_type='entity_resolution' and intelligence.entity_reference=encode(digest(org.entity_key,'sha256'),'hex')
      and intelligence.status in ('candidate','review','certified')) then
      insert into public.data_intelligence_records(organization_id,record_type,entity_type,entity_reference,payload,quality_score,status,source)
      values(org.organization_id,'entity_resolution','client',encode(digest(org.entity_key,'sha256'),'hex'),
        jsonb_build_object('candidateClientIds',org.ids,'candidateCount',org.duplicate_count),0.95,'candidate','deterministic-tax-id');
      duplicates_found:=duplicates_found+1;
    end if;
  end loop;
  for org in select id from public.organizations loop
    select count(*),coalesce(sum(outstanding_amount),0) into overdue_count,overdue_amount from public.invoices
      where organization_id=org.id and due_at<current_date and status in ('pending','promised');
    if not exists(select 1 from public.data_intelligence_records where organization_id=org.id and record_type='executive_narrative' and generated_at::date=current_date) then
      insert into public.data_intelligence_records(organization_id,record_type,entity_type,entity_reference,payload,quality_score,status,source)
      values(org.id,'executive_narrative','portfolio',current_date::text,jsonb_build_object('headline',
        format('%s facturas vencidas por %s',overdue_count,overdue_amount),'sources',jsonb_build_array('invoices'),'generatedBy','deterministic-template'),
        1,'review','authoritative-sql');
    end if;
  end loop;
  return jsonb_build_object('simulationsProcessed',simulations_processed,'duplicateGroupsFound',duplicates_found);
end $$;

revoke all on function public.configure_strategic_capability(text,jsonb),public.request_strategic_operation(text,jsonb,text),
  public.decide_strategic_request(text,uuid,text),public.strategic_expansion_console() from public,anon;
grant execute on function public.configure_strategic_capability(text,jsonb),public.request_strategic_operation(text,jsonb,text),
  public.decide_strategic_request(text,uuid,text),public.strategic_expansion_console() to authenticated;
revoke all on function public.record_strategic_evidence(uuid,text,jsonb),public.run_strategic_expansion_automation(integer) from public,anon,authenticated;
grant execute on function public.record_strategic_evidence(uuid,text,jsonb),public.run_strategic_expansion_automation(integer) to service_role;

insert into public.feature_flags(organization_id,key,enabled) values
  (null,'strategic_case_management_v1',false),(null,'unified_voice_email_calendar_v1',false),
  (null,'treasury_strategy_v1',false),(null,'knowledge_graph_v1',false),
  (null,'privacy_security_suite_v1',false),(null,'product_operations_v1',false),(null,'accessibility_aaa_v1',false)
on conflict (organization_id,key) do nothing;
