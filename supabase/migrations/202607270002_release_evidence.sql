-- migration-mode: expand
-- description: Evidencia inmutable para releases semanales sin interrupción.

create table private.release_evidence (
  id uuid primary key default gen_random_uuid(),
  source text not null
    check (source ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  environment text not null
    check (environment in ('ci', 'staging', 'production')),
  data_region text not null
    check (data_region ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  release_id text not null
    check (release_id ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{2,127}$'),
  previous_artifact_digest text not null
    check (previous_artifact_digest ~ '^[0-9a-f]{64}$'),
  candidate_artifact_digest text not null
    check (candidate_artifact_digest ~ '^[0-9a-f]{64}$'),
  deployment_strategy text not null
    check (deployment_strategy in ('canary', 'blue_green', 'rolling')),
  migration_mode text not null
    check (migration_mode in ('none', 'expand', 'contract')),
  probe_started_at timestamptz not null,
  deployment_started_at timestamptz not null,
  deployment_completed_at timestamptz not null,
  probe_ended_at timestamptz not null,
  probe_seconds numeric(12, 3) generated always as (
    extract(epoch from (probe_ended_at - probe_started_at))
  ) stored,
  request_count bigint not null check (request_count > 0),
  successful_request_count bigint not null
    check (successful_request_count >= 0),
  failed_request_count bigint not null check (failed_request_count >= 0),
  availability_percent numeric(8, 5) generated always as (
    round(100.0 * successful_request_count / request_count, 5)
  ) stored,
  p50_ms numeric(10, 2) not null check (p50_ms >= 0),
  p95_ms numeric(10, 2) not null check (p95_ms >= p50_ms),
  p99_ms numeric(10, 2) not null check (p99_ms >= p95_ms),
  interruption_seconds numeric(12, 3) not null
    check (interruption_seconds >= 0),
  max_consecutive_failures integer not null
    check (max_consecutive_failures >= 0),
  smoke_verified boolean not null,
  backward_compatibility_verified boolean not null,
  rollback_verified boolean not null,
  evidence_url text not null
    check (
      length(evidence_url) between 6 and 1000
      and evidence_url ~ '^(https://|ci://)'
    ),
  observed_at timestamptz not null default clock_timestamp(),
  check (previous_artifact_digest <> candidate_artifact_digest),
  check (
    successful_request_count + failed_request_count = request_count
  ),
  check (p99_ms <= 60000),
  check (probe_started_at <= deployment_started_at),
  check (deployment_started_at < deployment_completed_at),
  check (deployment_completed_at <= probe_ended_at),
  check (probe_ended_at <= observed_at + interval '5 minutes'),
  unique (source, environment, data_region, release_id)
);

create or replace function private.protect_release_evidence()
returns trigger
language plpgsql
set search_path = private
as $$
begin
  if tg_op = 'DELETE'
     and current_setting('cobraclaro.release_retention', true) = 'enabled' then
    return old;
  end if;
  raise exception 'La evidencia de release es inmutable.';
end;
$$;

create trigger release_evidence_is_immutable
before update or delete on private.release_evidence
for each row execute function private.protect_release_evidence();

create or replace function public.record_release_evidence(
  measurement_source text,
  requested_environment text,
  requested_data_region text,
  requested_release_id text,
  requested_previous_artifact_digest text,
  requested_candidate_artifact_digest text,
  requested_deployment_strategy text,
  requested_migration_mode text,
  requested_probe_started_at timestamptz,
  requested_deployment_started_at timestamptz,
  requested_deployment_completed_at timestamptz,
  requested_probe_ended_at timestamptz,
  requested_request_count bigint,
  requested_successful_request_count bigint,
  requested_failed_request_count bigint,
  requested_p50_ms numeric,
  requested_p95_ms numeric,
  requested_p99_ms numeric,
  requested_interruption_seconds numeric,
  requested_max_consecutive_failures integer,
  requested_smoke_verified boolean,
  requested_backward_compatibility_verified boolean,
  requested_rollback_verified boolean,
  requested_evidence_url text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  measurement_id uuid := gen_random_uuid();
  existing private.release_evidence%rowtype;
  recorded private.release_evidence%rowtype;
  inserted_rows integer;
  release_passed boolean;
begin
  if requested_probe_started_at < clock_timestamp() - interval '8 days'
     or requested_probe_ended_at > clock_timestamp() + interval '5 minutes'
     then
    raise exception 'La evidencia de release está fuera del rango de ingesta.';
  end if;
  if not exists (
    select 1 from public.country_packs
    where data_region = requested_data_region
  ) then
    raise exception 'La región de release no pertenece al catálogo.';
  end if;

  insert into private.release_evidence (
    id, source, environment, data_region, release_id,
    previous_artifact_digest, candidate_artifact_digest,
    deployment_strategy, migration_mode, probe_started_at,
    deployment_started_at, deployment_completed_at, probe_ended_at,
    request_count, successful_request_count, failed_request_count,
    p50_ms, p95_ms, p99_ms, interruption_seconds,
    max_consecutive_failures, smoke_verified,
    backward_compatibility_verified, rollback_verified, evidence_url
  )
  values (
    measurement_id, measurement_source, requested_environment,
    requested_data_region, requested_release_id,
    requested_previous_artifact_digest, requested_candidate_artifact_digest,
    requested_deployment_strategy, requested_migration_mode,
    requested_probe_started_at, requested_deployment_started_at,
    requested_deployment_completed_at, requested_probe_ended_at,
    requested_request_count, requested_successful_request_count,
    requested_failed_request_count, requested_p50_ms, requested_p95_ms,
    requested_p99_ms, requested_interruption_seconds,
    requested_max_consecutive_failures, requested_smoke_verified,
    requested_backward_compatibility_verified, requested_rollback_verified,
    requested_evidence_url
  )
  on conflict (source, environment, data_region, release_id) do nothing;
  get diagnostics inserted_rows = row_count;

  if inserted_rows = 0 then
    select * into strict existing
    from private.release_evidence evidence
    where evidence.source = measurement_source
      and evidence.environment = requested_environment
      and evidence.data_region = requested_data_region
      and evidence.release_id = requested_release_id;
    if existing.previous_artifact_digest
         is distinct from requested_previous_artifact_digest
       or existing.candidate_artifact_digest
         is distinct from requested_candidate_artifact_digest
       or existing.deployment_strategy
         is distinct from requested_deployment_strategy
       or existing.migration_mode is distinct from requested_migration_mode
       or existing.probe_started_at
         is distinct from requested_probe_started_at
       or existing.deployment_started_at
         is distinct from requested_deployment_started_at
       or existing.deployment_completed_at
         is distinct from requested_deployment_completed_at
       or existing.probe_ended_at is distinct from requested_probe_ended_at
       or existing.request_count is distinct from requested_request_count
       or existing.successful_request_count
         is distinct from requested_successful_request_count
       or existing.failed_request_count
         is distinct from requested_failed_request_count
       or existing.p50_ms is distinct from requested_p50_ms
       or existing.p95_ms is distinct from requested_p95_ms
       or existing.p99_ms is distinct from requested_p99_ms
       or existing.interruption_seconds
         is distinct from requested_interruption_seconds
       or existing.max_consecutive_failures
         is distinct from requested_max_consecutive_failures
       or existing.smoke_verified is distinct from requested_smoke_verified
       or existing.backward_compatibility_verified
         is distinct from requested_backward_compatibility_verified
       or existing.rollback_verified
         is distinct from requested_rollback_verified
       or existing.evidence_url is distinct from requested_evidence_url then
      raise exception 'La identidad de release ya tiene otra evidencia.';
    end if;
    recorded := existing;
  else
    select * into strict recorded
    from private.release_evidence where id = measurement_id;
  end if;

  release_passed :=
    recorded.availability_percent >= 99.95
    and recorded.p95_ms <= 300
    and recorded.interruption_seconds = 0
    and recorded.max_consecutive_failures < 3
    and recorded.smoke_verified
    and recorded.backward_compatibility_verified
    and recorded.rollback_verified
    and (
      (recorded.environment = 'production'
        and recorded.probe_seconds >= 900
        and recorded.request_count >= 1000)
      or
      (recorded.environment <> 'production'
        and recorded.probe_seconds >= 5
        and recorded.request_count >= 20)
    );

  return jsonb_build_object(
    'id', recorded.id,
    'duplicate', inserted_rows = 0,
    'releaseId', recorded.release_id,
    'environment', recorded.environment,
    'dataRegion', recorded.data_region,
    'availabilityPercent', recorded.availability_percent,
    'probeSeconds', recorded.probe_seconds,
    'releasePassed', release_passed,
    'recordedAt', recorded.observed_at
  );
end;
$$;

create or replace function public.evaluate_release_readiness(
  requested_environment text default 'production',
  as_of timestamptz default clock_timestamp(),
  max_evidence_age interval default interval '8 days'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  required_regions text[];
  selected_release_id text;
  covered_regions text[];
  missing_regions text[];
  latest_evidence jsonb;
  evidence_count integer;
  passing_count integer;
  consistent_artifacts boolean;
  evaluation_status text;
begin
  if requested_environment not in ('ci', 'staging', 'production') then
    raise exception 'El entorno de release no es válido.';
  end if;
  if max_evidence_age < interval '1 hour'
     or max_evidence_age > interval '31 days' then
    raise exception 'La vigencia debe estar entre una hora y 31 días.';
  end if;
  required_regions := case
    when requested_environment = 'production'
      then array['south-america-west', 'north-america']
    else array['south-america-west']
  end;

  select evidence.release_id
  into selected_release_id
  from private.release_evidence evidence
  where evidence.environment = requested_environment
    and evidence.deployment_completed_at > as_of - max_evidence_age
    and evidence.deployment_completed_at <= as_of
  order by evidence.deployment_completed_at desc
  limit 1;

  select
    coalesce(array_agg(evidence.data_region order by evidence.data_region),
      '{}'::text[]),
    coalesce(jsonb_agg(jsonb_build_object(
      'id', evidence.id,
      'dataRegion', evidence.data_region,
      'releaseId', evidence.release_id,
      'deploymentStrategy', evidence.deployment_strategy,
      'migrationMode', evidence.migration_mode,
      'availabilityPercent', evidence.availability_percent,
      'requestCount', evidence.request_count,
      'p95Ms', evidence.p95_ms,
      'p99Ms', evidence.p99_ms,
      'interruptionSeconds', evidence.interruption_seconds,
      'maxConsecutiveFailures', evidence.max_consecutive_failures,
      'probeSeconds', evidence.probe_seconds,
      'smokeVerified', evidence.smoke_verified,
      'backwardCompatibilityVerified',
        evidence.backward_compatibility_verified,
      'rollbackVerified', evidence.rollback_verified,
      'evidenceUrl', evidence.evidence_url,
      'releasePassed', (
        evidence.availability_percent >= 99.95
        and evidence.p95_ms <= 300
        and evidence.interruption_seconds = 0
        and evidence.max_consecutive_failures < 3
        and evidence.smoke_verified
        and evidence.backward_compatibility_verified
        and evidence.rollback_verified
        and (
          (evidence.environment = 'production'
            and evidence.probe_seconds >= 900
            and evidence.request_count >= 1000)
          or
          (evidence.environment <> 'production'
            and evidence.probe_seconds >= 5
            and evidence.request_count >= 20)
        )
      )
    ) order by evidence.data_region), '[]'::jsonb),
    count(*),
    count(*) filter (where
      evidence.availability_percent >= 99.95
      and evidence.p95_ms <= 300
      and evidence.interruption_seconds = 0
      and evidence.max_consecutive_failures < 3
      and evidence.smoke_verified
      and evidence.backward_compatibility_verified
      and evidence.rollback_verified
      and (
        (evidence.environment = 'production'
          and evidence.probe_seconds >= 900
          and evidence.request_count >= 1000)
        or
        (evidence.environment <> 'production'
          and evidence.probe_seconds >= 5
          and evidence.request_count >= 20)
      )
    ),
    count(distinct evidence.previous_artifact_digest) = 1
      and count(distinct evidence.candidate_artifact_digest) = 1
  into covered_regions, latest_evidence, evidence_count, passing_count,
    consistent_artifacts
  from private.release_evidence evidence
  where evidence.environment = requested_environment
    and evidence.release_id = selected_release_id
    and evidence.data_region = any(required_regions);

  select coalesce(array_agg(region order by region), '{}'::text[])
  into missing_regions
  from unnest(required_regions) region
  where not region = any(covered_regions);

  evaluation_status := case
    when selected_release_id is null
      or evidence_count < cardinality(required_regions)
      then 'insufficient_evidence'
    when passing_count < cardinality(required_regions)
      or not consistent_artifacts
      then 'breached'
    else 'healthy'
  end;

  return jsonb_build_object(
    'status', evaluation_status,
    'environment', requested_environment,
    'releaseId', selected_release_id,
    'evaluatedAt', as_of,
    'weeklyTargetMet',
      evaluation_status = 'healthy' and max_evidence_age <= interval '8 days',
    'availabilityTargetPercent', 99.95,
    'latencyTargetP95Ms', 300,
    'requiredRegions', to_jsonb(required_regions),
    'coveredRegions', to_jsonb(covered_regions),
    'missingRegions', to_jsonb(missing_regions),
    'consistentArtifacts', consistent_artifacts,
    'latestEvidence', latest_evidence
  );
end;
$$;

create or replace function public.purge_release_evidence(
  before_time timestamptz default (clock_timestamp() - interval '400 days')
)
returns integer
language plpgsql
security definer
set search_path = private
as $$
declare
  deleted_rows integer;
begin
  perform set_config('cobraclaro.release_retention', 'enabled', true);
  delete from private.release_evidence
  where deployment_completed_at < before_time;
  get diagnostics deleted_rows = row_count;
  perform set_config('cobraclaro.release_retention', 'disabled', true);
  return deleted_rows;
end;
$$;

revoke all on function public.record_release_evidence(
  text, text, text, text, text, text, text, text,
  timestamptz, timestamptz, timestamptz, timestamptz,
  bigint, bigint, bigint, numeric, numeric, numeric, numeric, integer,
  boolean, boolean, boolean, text
) from public, anon, authenticated;
grant execute on function public.record_release_evidence(
  text, text, text, text, text, text, text, text,
  timestamptz, timestamptz, timestamptz, timestamptz,
  bigint, bigint, bigint, numeric, numeric, numeric, numeric, integer,
  boolean, boolean, boolean, text
) to service_role;
revoke all on function public.evaluate_release_readiness(
  text, timestamptz, interval
) from public, anon, authenticated;
grant execute on function public.evaluate_release_readiness(
  text, timestamptz, interval
) to service_role;
revoke all on function public.purge_release_evidence(timestamptz)
from public, anon, authenticated;
grant execute on function public.purge_release_evidence(timestamptz)
to service_role;
