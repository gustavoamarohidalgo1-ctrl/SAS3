-- migration-mode: expand
-- description: Evidencia regional inmutable de aislamiento multiempresa.

create table private.tenant_isolation_evidence (
  id uuid primary key default gen_random_uuid(),
  source text not null
    check (source ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  environment text not null
    check (environment in ('staging', 'production')),
  data_region text not null
    check (data_region ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  assessment_id text not null
    check (assessment_id ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{2,127}$'),
  policy_digest text not null check (policy_digest ~ '^[0-9a-f]{64}$'),
  rls_table_count integer not null check (rls_table_count > 0),
  tested_table_count integer not null check (tested_table_count > 0),
  tested_rpc_count integer not null check (tested_rpc_count >= 0),
  tenant_pair_count integer not null check (tenant_pair_count >= 2),
  unauthorized_read_count bigint not null
    check (unauthorized_read_count >= 0),
  unauthorized_write_count bigint not null
    check (unauthorized_write_count >= 0),
  unauthorized_financial_mutation_count bigint not null
    check (unauthorized_financial_mutation_count >= 0),
  privileged_bypass_reviewed boolean not null,
  api_tenant_selector_rejected boolean not null,
  evidence_url text not null
    check (
      length(evidence_url) between 6 and 1000
      and evidence_url ~ '^(https://|ci://)'
    ),
  observed_at timestamptz not null default clock_timestamp(),
  unique (source, environment, data_region, assessment_id)
);

create or replace function private.protect_tenant_isolation_evidence()
returns trigger
language plpgsql
set search_path = private
as $$
begin
  if tg_op = 'DELETE'
     and current_setting('cobraclaro.isolation_retention', true) = 'enabled'
     then
    return old;
  end if;
  raise exception 'La evidencia de aislamiento es inmutable.';
end;
$$;

create trigger tenant_isolation_evidence_is_immutable
before update or delete on private.tenant_isolation_evidence
for each row execute function private.protect_tenant_isolation_evidence();

create or replace function public.record_tenant_isolation_evidence(
  measurement_source text,
  requested_environment text,
  requested_data_region text,
  requested_assessment_id text,
  requested_policy_digest text,
  requested_rls_table_count integer,
  requested_tested_table_count integer,
  requested_tested_rpc_count integer,
  requested_tenant_pair_count integer,
  requested_unauthorized_read_count bigint,
  requested_unauthorized_write_count bigint,
  requested_unauthorized_financial_mutation_count bigint,
  requested_privileged_bypass_reviewed boolean,
  requested_api_tenant_selector_rejected boolean,
  requested_evidence_url text,
  requested_observed_at timestamptz default clock_timestamp()
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  measurement_id uuid := gen_random_uuid();
  existing private.tenant_isolation_evidence%rowtype;
  recorded private.tenant_isolation_evidence%rowtype;
  inserted_rows integer;
  objectives_met boolean;
begin
  if requested_observed_at < clock_timestamp() - interval '32 days'
     or requested_observed_at > clock_timestamp() + interval '5 minutes' then
    raise exception 'La evaluación de aislamiento está fuera del rango.';
  end if;
  if not exists (
    select 1 from public.country_packs
    where data_region = requested_data_region
  ) then
    raise exception 'La región de aislamiento no pertenece al catálogo.';
  end if;

  insert into private.tenant_isolation_evidence (
    id, source, environment, data_region, assessment_id, policy_digest,
    rls_table_count, tested_table_count, tested_rpc_count, tenant_pair_count,
    unauthorized_read_count, unauthorized_write_count,
    unauthorized_financial_mutation_count, privileged_bypass_reviewed,
    api_tenant_selector_rejected, evidence_url, observed_at
  )
  values (
    measurement_id, measurement_source, requested_environment,
    requested_data_region, requested_assessment_id, requested_policy_digest,
    requested_rls_table_count, requested_tested_table_count,
    requested_tested_rpc_count, requested_tenant_pair_count,
    requested_unauthorized_read_count, requested_unauthorized_write_count,
    requested_unauthorized_financial_mutation_count,
    requested_privileged_bypass_reviewed,
    requested_api_tenant_selector_rejected, requested_evidence_url,
    requested_observed_at
  )
  on conflict (source, environment, data_region, assessment_id) do nothing;
  get diagnostics inserted_rows = row_count;

  if inserted_rows = 0 then
    select * into strict existing
    from private.tenant_isolation_evidence evidence
    where evidence.source = measurement_source
      and evidence.environment = requested_environment
      and evidence.data_region = requested_data_region
      and evidence.assessment_id = requested_assessment_id;
    if existing.policy_digest is distinct from requested_policy_digest
       or existing.rls_table_count
         is distinct from requested_rls_table_count
       or existing.tested_table_count
         is distinct from requested_tested_table_count
       or existing.tested_rpc_count
         is distinct from requested_tested_rpc_count
       or existing.tenant_pair_count
         is distinct from requested_tenant_pair_count
       or existing.unauthorized_read_count
         is distinct from requested_unauthorized_read_count
       or existing.unauthorized_write_count
         is distinct from requested_unauthorized_write_count
       or existing.unauthorized_financial_mutation_count
         is distinct from requested_unauthorized_financial_mutation_count
       or existing.privileged_bypass_reviewed
         is distinct from requested_privileged_bypass_reviewed
       or existing.api_tenant_selector_rejected
         is distinct from requested_api_tenant_selector_rejected
       or existing.evidence_url is distinct from requested_evidence_url
       or existing.observed_at is distinct from requested_observed_at then
      raise exception 'La identidad de aislamiento ya tiene otra evidencia.';
    end if;
    recorded := existing;
  else
    select * into strict recorded
    from private.tenant_isolation_evidence where id = measurement_id;
  end if;

  objectives_met :=
    recorded.tested_table_count >= recorded.rls_table_count
    and recorded.tested_rpc_count >= 8
    and recorded.tenant_pair_count >= 2
    and recorded.unauthorized_read_count = 0
    and recorded.unauthorized_write_count = 0
    and recorded.unauthorized_financial_mutation_count = 0
    and recorded.privileged_bypass_reviewed
    and recorded.api_tenant_selector_rejected;

  return jsonb_build_object(
    'id', recorded.id,
    'duplicate', inserted_rows = 0,
    'environment', recorded.environment,
    'dataRegion', recorded.data_region,
    'assessmentId', recorded.assessment_id,
    'testedTableCount', recorded.tested_table_count,
    'testedRpcCount', recorded.tested_rpc_count,
    'objectivesMet', objectives_met,
    'recordedAt', recorded.observed_at
  );
end;
$$;

create or replace function public.evaluate_tenant_isolation_readiness(
  requested_environment text default 'production',
  as_of timestamptz default clock_timestamp(),
  max_evidence_age interval default interval '31 days'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  required_regions text[];
  selected_assessment_id text;
  covered_regions text[];
  missing_regions text[];
  latest_evidence jsonb;
  evidence_count integer;
  passing_count integer;
  consistent_policy boolean;
  evaluation_status text;
begin
  if requested_environment not in ('staging', 'production') then
    raise exception 'El entorno de aislamiento no es válido.';
  end if;
  if max_evidence_age < interval '1 day'
     or max_evidence_age > interval '32 days' then
    raise exception 'La vigencia debe estar entre 1 y 32 días.';
  end if;
  required_regions := case
    when requested_environment = 'production'
      then array['south-america-west', 'north-america']
    else array['south-america-west']
  end;

  select evidence.assessment_id
  into selected_assessment_id
  from private.tenant_isolation_evidence evidence
  where evidence.environment = requested_environment
    and evidence.observed_at > as_of - max_evidence_age
    and evidence.observed_at <= as_of
  order by evidence.observed_at desc
  limit 1;

  select
    coalesce(array_agg(evidence.data_region order by evidence.data_region),
      '{}'::text[]),
    coalesce(jsonb_agg(jsonb_build_object(
      'id', evidence.id,
      'dataRegion', evidence.data_region,
      'assessmentId', evidence.assessment_id,
      'policyDigest', evidence.policy_digest,
      'rlsTableCount', evidence.rls_table_count,
      'testedTableCount', evidence.tested_table_count,
      'testedRpcCount', evidence.tested_rpc_count,
      'tenantPairCount', evidence.tenant_pair_count,
      'unauthorizedReadCount', evidence.unauthorized_read_count,
      'unauthorizedWriteCount', evidence.unauthorized_write_count,
      'unauthorizedFinancialMutationCount',
        evidence.unauthorized_financial_mutation_count,
      'privilegedBypassReviewed', evidence.privileged_bypass_reviewed,
      'apiTenantSelectorRejected', evidence.api_tenant_selector_rejected,
      'evidenceUrl', evidence.evidence_url,
      'objectivesMet', (
        evidence.tested_table_count >= evidence.rls_table_count
        and evidence.tested_rpc_count >= 8
        and evidence.tenant_pair_count >= 2
        and evidence.unauthorized_read_count = 0
        and evidence.unauthorized_write_count = 0
        and evidence.unauthorized_financial_mutation_count = 0
        and evidence.privileged_bypass_reviewed
        and evidence.api_tenant_selector_rejected
      )
    ) order by evidence.data_region), '[]'::jsonb),
    count(*),
    count(*) filter (where
      evidence.tested_table_count >= evidence.rls_table_count
      and evidence.tested_rpc_count >= 8
      and evidence.tenant_pair_count >= 2
      and evidence.unauthorized_read_count = 0
      and evidence.unauthorized_write_count = 0
      and evidence.unauthorized_financial_mutation_count = 0
      and evidence.privileged_bypass_reviewed
      and evidence.api_tenant_selector_rejected
    ),
    count(distinct evidence.policy_digest) = 1
  into covered_regions, latest_evidence, evidence_count, passing_count,
    consistent_policy
  from private.tenant_isolation_evidence evidence
  where evidence.environment = requested_environment
    and evidence.assessment_id = selected_assessment_id
    and evidence.data_region = any(required_regions);

  select coalesce(array_agg(region order by region), '{}'::text[])
  into missing_regions
  from unnest(required_regions) region
  where not region = any(covered_regions);

  evaluation_status := case
    when selected_assessment_id is null
      or evidence_count < cardinality(required_regions)
      then 'insufficient_evidence'
    when passing_count < cardinality(required_regions)
      or not consistent_policy
      then 'breached'
    else 'healthy'
  end;

  return jsonb_build_object(
    'status', evaluation_status,
    'environment', requested_environment,
    'assessmentId', selected_assessment_id,
    'evaluatedAt', as_of,
    'requiredRegions', to_jsonb(required_regions),
    'coveredRegions', to_jsonb(covered_regions),
    'missingRegions', to_jsonb(missing_regions),
    'consistentPolicy', consistent_policy,
    'latestEvidence', latest_evidence
  );
end;
$$;

create or replace function public.purge_tenant_isolation_evidence(
  before_time timestamptz default (clock_timestamp() - interval '2555 days')
)
returns integer
language plpgsql
security definer
set search_path = private
as $$
declare
  deleted_rows integer;
begin
  perform set_config('cobraclaro.isolation_retention', 'enabled', true);
  delete from private.tenant_isolation_evidence
  where observed_at < before_time;
  get diagnostics deleted_rows = row_count;
  perform set_config('cobraclaro.isolation_retention', 'disabled', true);
  return deleted_rows;
end;
$$;

revoke all on function public.record_tenant_isolation_evidence(
  text, text, text, text, text, integer, integer, integer, integer,
  bigint, bigint, bigint, boolean, boolean, text, timestamptz
) from public, anon, authenticated;
grant execute on function public.record_tenant_isolation_evidence(
  text, text, text, text, text, integer, integer, integer, integer,
  bigint, bigint, bigint, boolean, boolean, text, timestamptz
) to service_role;
revoke all on function public.evaluate_tenant_isolation_readiness(
  text, timestamptz, interval
) from public, anon, authenticated;
grant execute on function public.evaluate_tenant_isolation_readiness(
  text, timestamptz, interval
) to service_role;
revoke all on function public.purge_tenant_isolation_evidence(timestamptz)
from public, anon, authenticated;
grant execute on function public.purge_tenant_isolation_evidence(timestamptz)
to service_role;

create or replace function public.evaluate_production_reliability(
  as_of timestamptz default clock_timestamp()
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  checks jsonb;
  blocking_checks jsonb;
  evaluation_status text;
begin
  checks := jsonb_build_object(
    'slo1Hour', public.evaluate_api_slo(as_of, interval '1 hour'),
    'slo6Hours', public.evaluate_api_slo(as_of, interval '6 hours'),
    'slo30Days', public.evaluate_api_slo(as_of, interval '30 days'),
    'disasterRecovery', public.evaluate_dr_readiness(
      'production', as_of, interval '100 days'
    ),
    'infrastructureTopology', public.evaluate_infrastructure_readiness(
      'production', as_of, interval '31 days'
    ),
    'tenantIsolation', public.evaluate_tenant_isolation_readiness(
      'production', as_of, interval '31 days'
    ),
    'weeklyRelease', public.evaluate_release_readiness(
      'production', as_of, interval '8 days'
    )
  );

  select coalesce(
    jsonb_agg(jsonb_build_object(
      'check', item.key,
      'status', item.value ->> 'status'
    ) order by item.key),
    '[]'::jsonb
  )
  into blocking_checks
  from jsonb_each(checks) item
  where item.value ->> 'status' <> 'healthy';

  evaluation_status := case
    when exists (
      select 1 from jsonb_each(checks) item
      where item.value ->> 'status' = 'breached'
    ) then 'breached'
    when jsonb_array_length(blocking_checks) > 0
      then 'insufficient_evidence'
    else 'healthy'
  end;

  return jsonb_build_object(
    'status', evaluation_status,
    'productionReady', evaluation_status = 'healthy',
    'evaluatedAt', as_of,
    'blockingChecks', blocking_checks,
    'checks', checks
  );
end;
$$;
