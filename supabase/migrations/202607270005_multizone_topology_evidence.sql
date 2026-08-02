-- migration-mode: expand
-- description: Evidencia regional inmutable de infraestructura multi-zona.

create table private.infrastructure_topology_evidence (
  id uuid primary key default gen_random_uuid(),
  source text not null
    check (source ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  environment text not null
    check (environment in ('staging', 'production')),
  data_region text not null
    check (data_region ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  attestation_id text not null
    check (attestation_id ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{2,127}$'),
  topology_digest text not null
    check (topology_digest ~ '^[0-9a-f]{64}$'),
  compute_provider text not null
    check (compute_provider ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  database_provider text not null
    check (database_provider ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  api_zone_count integer not null check (api_zone_count between 1 and 32),
  database_zone_count integer not null
    check (database_zone_count between 1 and 32),
  load_balancer_health_verified boolean not null,
  database_ha_verified boolean not null,
  pitr_enabled boolean not null,
  backups_encrypted boolean not null,
  private_networking_enabled boolean not null,
  secrets_region_scoped boolean not null,
  data_residency_verified boolean not null,
  evidence_url text not null
    check (
      length(evidence_url) between 6 and 1000
      and evidence_url ~ '^(https://|ci://)'
    ),
  observed_at timestamptz not null default clock_timestamp(),
  unique (source, environment, data_region, attestation_id)
);

create or replace function private.protect_infrastructure_topology_evidence()
returns trigger
language plpgsql
set search_path = private
as $$
begin
  if tg_op = 'DELETE'
     and current_setting('cobraclaro.topology_retention', true) = 'enabled'
     then
    return old;
  end if;
  raise exception 'La evidencia de topología es inmutable.';
end;
$$;

create trigger infrastructure_topology_evidence_is_immutable
before update or delete on private.infrastructure_topology_evidence
for each row
execute function private.protect_infrastructure_topology_evidence();

create or replace function public.record_infrastructure_topology_evidence(
  measurement_source text,
  requested_environment text,
  requested_data_region text,
  requested_attestation_id text,
  requested_topology_digest text,
  requested_compute_provider text,
  requested_database_provider text,
  requested_api_zone_count integer,
  requested_database_zone_count integer,
  requested_load_balancer_health_verified boolean,
  requested_database_ha_verified boolean,
  requested_pitr_enabled boolean,
  requested_backups_encrypted boolean,
  requested_private_networking_enabled boolean,
  requested_secrets_region_scoped boolean,
  requested_data_residency_verified boolean,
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
  existing private.infrastructure_topology_evidence%rowtype;
  recorded private.infrastructure_topology_evidence%rowtype;
  inserted_rows integer;
  objectives_met boolean;
begin
  if requested_observed_at < clock_timestamp() - interval '32 days'
     or requested_observed_at > clock_timestamp() + interval '5 minutes' then
    raise exception 'La atestación de topología está fuera del rango.';
  end if;
  if not exists (
    select 1 from public.country_packs
    where data_region = requested_data_region
  ) then
    raise exception 'La región de topología no pertenece al catálogo.';
  end if;

  insert into private.infrastructure_topology_evidence (
    id, source, environment, data_region, attestation_id, topology_digest,
    compute_provider, database_provider, api_zone_count, database_zone_count,
    load_balancer_health_verified, database_ha_verified, pitr_enabled,
    backups_encrypted, private_networking_enabled, secrets_region_scoped,
    data_residency_verified, evidence_url, observed_at
  )
  values (
    measurement_id, measurement_source, requested_environment,
    requested_data_region, requested_attestation_id,
    requested_topology_digest, requested_compute_provider,
    requested_database_provider, requested_api_zone_count,
    requested_database_zone_count,
    requested_load_balancer_health_verified, requested_database_ha_verified,
    requested_pitr_enabled, requested_backups_encrypted,
    requested_private_networking_enabled, requested_secrets_region_scoped,
    requested_data_residency_verified, requested_evidence_url,
    requested_observed_at
  )
  on conflict (source, environment, data_region, attestation_id) do nothing;
  get diagnostics inserted_rows = row_count;

  if inserted_rows = 0 then
    select * into strict existing
    from private.infrastructure_topology_evidence evidence
    where evidence.source = measurement_source
      and evidence.environment = requested_environment
      and evidence.data_region = requested_data_region
      and evidence.attestation_id = requested_attestation_id;
    if existing.topology_digest is distinct from requested_topology_digest
       or existing.compute_provider
         is distinct from requested_compute_provider
       or existing.database_provider
         is distinct from requested_database_provider
       or existing.api_zone_count is distinct from requested_api_zone_count
       or existing.database_zone_count
         is distinct from requested_database_zone_count
       or existing.load_balancer_health_verified
         is distinct from requested_load_balancer_health_verified
       or existing.database_ha_verified
         is distinct from requested_database_ha_verified
       or existing.pitr_enabled is distinct from requested_pitr_enabled
       or existing.backups_encrypted
         is distinct from requested_backups_encrypted
       or existing.private_networking_enabled
         is distinct from requested_private_networking_enabled
       or existing.secrets_region_scoped
         is distinct from requested_secrets_region_scoped
       or existing.data_residency_verified
         is distinct from requested_data_residency_verified
       or existing.evidence_url is distinct from requested_evidence_url
       or existing.observed_at is distinct from requested_observed_at then
      raise exception 'La identidad de topología ya tiene otra evidencia.';
    end if;
    recorded := existing;
  else
    select * into strict recorded
    from private.infrastructure_topology_evidence
    where id = measurement_id;
  end if;

  objectives_met :=
    recorded.api_zone_count >= 2
    and recorded.database_zone_count >= 2
    and recorded.load_balancer_health_verified
    and recorded.database_ha_verified
    and recorded.pitr_enabled
    and recorded.backups_encrypted
    and recorded.private_networking_enabled
    and recorded.secrets_region_scoped
    and recorded.data_residency_verified;

  return jsonb_build_object(
    'id', recorded.id,
    'duplicate', inserted_rows = 0,
    'environment', recorded.environment,
    'dataRegion', recorded.data_region,
    'attestationId', recorded.attestation_id,
    'apiZoneCount', recorded.api_zone_count,
    'databaseZoneCount', recorded.database_zone_count,
    'objectivesMet', objectives_met,
    'recordedAt', recorded.observed_at
  );
end;
$$;

create or replace function public.evaluate_infrastructure_readiness(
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
  selected_attestation_id text;
  covered_regions text[];
  missing_regions text[];
  latest_evidence jsonb;
  evidence_count integer;
  passing_count integer;
  consistent_topology boolean;
  evaluation_status text;
begin
  if requested_environment not in ('staging', 'production') then
    raise exception 'El entorno de topología no es válido.';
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

  select evidence.attestation_id
  into selected_attestation_id
  from private.infrastructure_topology_evidence evidence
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
      'attestationId', evidence.attestation_id,
      'topologyDigest', evidence.topology_digest,
      'computeProvider', evidence.compute_provider,
      'databaseProvider', evidence.database_provider,
      'apiZoneCount', evidence.api_zone_count,
      'databaseZoneCount', evidence.database_zone_count,
      'loadBalancerHealthVerified',
        evidence.load_balancer_health_verified,
      'databaseHaVerified', evidence.database_ha_verified,
      'pitrEnabled', evidence.pitr_enabled,
      'backupsEncrypted', evidence.backups_encrypted,
      'privateNetworkingEnabled', evidence.private_networking_enabled,
      'secretsRegionScoped', evidence.secrets_region_scoped,
      'dataResidencyVerified', evidence.data_residency_verified,
      'evidenceUrl', evidence.evidence_url,
      'objectivesMet', (
        evidence.api_zone_count >= 2
        and evidence.database_zone_count >= 2
        and evidence.load_balancer_health_verified
        and evidence.database_ha_verified
        and evidence.pitr_enabled
        and evidence.backups_encrypted
        and evidence.private_networking_enabled
        and evidence.secrets_region_scoped
        and evidence.data_residency_verified
      )
    ) order by evidence.data_region), '[]'::jsonb),
    count(*),
    count(*) filter (where
      evidence.api_zone_count >= 2
      and evidence.database_zone_count >= 2
      and evidence.load_balancer_health_verified
      and evidence.database_ha_verified
      and evidence.pitr_enabled
      and evidence.backups_encrypted
      and evidence.private_networking_enabled
      and evidence.secrets_region_scoped
      and evidence.data_residency_verified
    ),
    count(distinct evidence.topology_digest) = 1
  into covered_regions, latest_evidence, evidence_count, passing_count,
    consistent_topology
  from private.infrastructure_topology_evidence evidence
  where evidence.environment = requested_environment
    and evidence.attestation_id = selected_attestation_id
    and evidence.data_region = any(required_regions);

  select coalesce(array_agg(region order by region), '{}'::text[])
  into missing_regions
  from unnest(required_regions) region
  where not region = any(covered_regions);

  evaluation_status := case
    when selected_attestation_id is null
      or evidence_count < cardinality(required_regions)
      then 'insufficient_evidence'
    when passing_count < cardinality(required_regions)
      or not consistent_topology
      then 'breached'
    else 'healthy'
  end;

  return jsonb_build_object(
    'status', evaluation_status,
    'environment', requested_environment,
    'attestationId', selected_attestation_id,
    'evaluatedAt', as_of,
    'requiredApiZonesPerRegion', 2,
    'requiredDatabaseZonesPerRegion', 2,
    'requiredRegions', to_jsonb(required_regions),
    'coveredRegions', to_jsonb(covered_regions),
    'missingRegions', to_jsonb(missing_regions),
    'consistentTopology', consistent_topology,
    'latestEvidence', latest_evidence
  );
end;
$$;

create or replace function public.purge_infrastructure_topology_evidence(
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
  perform set_config('cobraclaro.topology_retention', 'enabled', true);
  delete from private.infrastructure_topology_evidence
  where observed_at < before_time;
  get diagnostics deleted_rows = row_count;
  perform set_config('cobraclaro.topology_retention', 'disabled', true);
  return deleted_rows;
end;
$$;

revoke all on function public.record_infrastructure_topology_evidence(
  text, text, text, text, text, text, text, integer, integer,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, text,
  timestamptz
) from public, anon, authenticated;
grant execute on function public.record_infrastructure_topology_evidence(
  text, text, text, text, text, text, text, integer, integer,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, text,
  timestamptz
) to service_role;
revoke all on function public.evaluate_infrastructure_readiness(
  text, timestamptz, interval
) from public, anon, authenticated;
grant execute on function public.evaluate_infrastructure_readiness(
  text, timestamptz, interval
) to service_role;
revoke all on function public.purge_infrastructure_topology_evidence(
  timestamptz
) from public, anon, authenticated;
grant execute on function public.purge_infrastructure_topology_evidence(
  timestamptz
) to service_role;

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
