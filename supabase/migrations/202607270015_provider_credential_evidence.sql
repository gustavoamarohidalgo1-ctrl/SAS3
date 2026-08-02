-- migration-mode: expand
-- description: Evidencia inmutable de rotación regional de credenciales.

create table private.provider_credential_evidence (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source ~ '^[a-z0-9][a-z0-9._-]{2,127}$'),
  environment text not null check (environment in ('staging', 'production')),
  data_region text not null
    check (data_region in ('south-america-west', 'north-america')),
  attestation_id text not null
    check (attestation_id ~ '^[a-z0-9][a-z0-9._-]{2,127}$'),
  evidence_digest text not null check (evidence_digest ~ '^[0-9a-f]{64}$'),
  broker_provider text not null
    check (broker_provider ~ '^[a-z0-9][a-z0-9._-]{2,127}$'),
  key_store_provider text not null
    check (key_store_provider ~ '^[a-z0-9][a-z0-9._-]{2,127}$'),
  workload_identity_provider text not null
    check (workload_identity_provider ~ '^[a-z0-9][a-z0-9._-]{2,127}$'),
  broker_region_scoped boolean not null,
  workload_identity_verified boolean not null,
  cross_organization_denied boolean not null,
  cross_region_denied boolean not null,
  previous_version_revoked boolean not null,
  audit_redaction_verified boolean not null,
  bank_previous_version_sha256 text not null
    check (bank_previous_version_sha256 ~ '^[0-9a-f]{64}$'),
  bank_active_version_sha256 text not null
    check (bank_active_version_sha256 ~ '^[0-9a-f]{64}$'),
  bank_rotated_at timestamptz not null,
  bank_active_expires_at timestamptz not null,
  tax_previous_version_sha256 text not null
    check (tax_previous_version_sha256 ~ '^[0-9a-f]{64}$'),
  tax_active_version_sha256 text not null
    check (tax_active_version_sha256 ~ '^[0-9a-f]{64}$'),
  tax_rotated_at timestamptz not null,
  tax_active_expires_at timestamptz not null,
  evidence_url text not null check (
    length(evidence_url) between 6 and 1000
    and evidence_url ~ '^(https://|ci://)'
    and evidence_url !~ '[?#]'
    and evidence_url !~ '^https://[^/]*@'
  ),
  observed_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  unique (source, environment, data_region, attestation_id),
  check (bank_previous_version_sha256 <> bank_active_version_sha256),
  check (tax_previous_version_sha256 <> tax_active_version_sha256),
  check (
    bank_rotated_at between observed_at - interval '90 days' and observed_at
    and tax_rotated_at between observed_at - interval '90 days' and observed_at
  ),
  check (
    bank_active_expires_at >= observed_at + interval '30 seconds'
    and tax_active_expires_at >= observed_at + interval '30 seconds'
  )
);

create or replace function private.protect_provider_credential_evidence()
returns trigger
language plpgsql
set search_path = private
as $$
begin
  if tg_op = 'DELETE'
     and current_setting(
       'cobraclaro.provider_credential_retention', true
     ) = 'enabled' then
    return old;
  end if;
  raise exception 'La evidencia de credenciales es inmutable.';
end;
$$;

create trigger provider_credential_evidence_is_immutable
before update or delete on private.provider_credential_evidence
for each row execute function private.protect_provider_credential_evidence();

create or replace function public.record_provider_credential_evidence(
  measurement_source text,
  requested_environment text,
  requested_data_region text,
  requested_attestation_id text,
  requested_evidence_digest text,
  requested_broker_provider text,
  requested_key_store_provider text,
  requested_workload_identity_provider text,
  requested_broker_region_scoped boolean,
  requested_workload_identity_verified boolean,
  requested_cross_organization_denied boolean,
  requested_cross_region_denied boolean,
  requested_previous_version_revoked boolean,
  requested_audit_redaction_verified boolean,
  requested_bank_previous_version_sha256 text,
  requested_bank_active_version_sha256 text,
  requested_bank_rotated_at timestamptz,
  requested_bank_active_expires_at timestamptz,
  requested_tax_previous_version_sha256 text,
  requested_tax_active_version_sha256 text,
  requested_tax_rotated_at timestamptz,
  requested_tax_active_expires_at timestamptz,
  requested_evidence_url text,
  requested_observed_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  measurement_id uuid := gen_random_uuid();
  existing private.provider_credential_evidence%rowtype;
  recorded private.provider_credential_evidence%rowtype;
  inserted_rows integer;
  objectives_met boolean;
begin
  if requested_observed_at < clock_timestamp() - interval '32 days'
     or requested_observed_at > clock_timestamp() + interval '5 minutes' then
    raise exception 'La atestación de credenciales está fuera del rango.';
  end if;
  if requested_environment = 'production'
     and requested_evidence_url !~ '^https://' then
    raise exception 'La evidencia productiva debe usar HTTPS.';
  end if;
  if not exists (
    select 1 from public.country_packs
    where data_region = requested_data_region
  ) then
    raise exception 'La región de credenciales no pertenece al catálogo.';
  end if;

  insert into private.provider_credential_evidence (
    id, source, environment, data_region, attestation_id, evidence_digest,
    broker_provider, key_store_provider, workload_identity_provider,
    broker_region_scoped, workload_identity_verified,
    cross_organization_denied, cross_region_denied,
    previous_version_revoked, audit_redaction_verified,
    bank_previous_version_sha256, bank_active_version_sha256,
    bank_rotated_at, bank_active_expires_at,
    tax_previous_version_sha256, tax_active_version_sha256,
    tax_rotated_at, tax_active_expires_at, evidence_url, observed_at
  ) values (
    measurement_id, measurement_source, requested_environment,
    requested_data_region, requested_attestation_id,
    requested_evidence_digest, requested_broker_provider,
    requested_key_store_provider, requested_workload_identity_provider,
    requested_broker_region_scoped, requested_workload_identity_verified,
    requested_cross_organization_denied, requested_cross_region_denied,
    requested_previous_version_revoked, requested_audit_redaction_verified,
    requested_bank_previous_version_sha256,
    requested_bank_active_version_sha256, requested_bank_rotated_at,
    requested_bank_active_expires_at,
    requested_tax_previous_version_sha256,
    requested_tax_active_version_sha256, requested_tax_rotated_at,
    requested_tax_active_expires_at, requested_evidence_url,
    requested_observed_at
  )
  on conflict (source, environment, data_region, attestation_id) do nothing;
  get diagnostics inserted_rows = row_count;

  if inserted_rows = 0 then
    select * into strict existing
    from private.provider_credential_evidence evidence
    where evidence.source = measurement_source
      and evidence.environment = requested_environment
      and evidence.data_region = requested_data_region
      and evidence.attestation_id = requested_attestation_id;
    if existing.evidence_digest is distinct from requested_evidence_digest
       or existing.broker_provider is distinct from requested_broker_provider
       or existing.key_store_provider
         is distinct from requested_key_store_provider
       or existing.workload_identity_provider
         is distinct from requested_workload_identity_provider
       or existing.broker_region_scoped
         is distinct from requested_broker_region_scoped
       or existing.workload_identity_verified
         is distinct from requested_workload_identity_verified
       or existing.cross_organization_denied
         is distinct from requested_cross_organization_denied
       or existing.cross_region_denied
         is distinct from requested_cross_region_denied
       or existing.previous_version_revoked
         is distinct from requested_previous_version_revoked
       or existing.audit_redaction_verified
         is distinct from requested_audit_redaction_verified
       or existing.bank_previous_version_sha256
         is distinct from requested_bank_previous_version_sha256
       or existing.bank_active_version_sha256
         is distinct from requested_bank_active_version_sha256
       or existing.bank_rotated_at is distinct from requested_bank_rotated_at
       or existing.bank_active_expires_at
         is distinct from requested_bank_active_expires_at
       or existing.tax_previous_version_sha256
         is distinct from requested_tax_previous_version_sha256
       or existing.tax_active_version_sha256
         is distinct from requested_tax_active_version_sha256
       or existing.tax_rotated_at is distinct from requested_tax_rotated_at
       or existing.tax_active_expires_at
         is distinct from requested_tax_active_expires_at
       or existing.evidence_url is distinct from requested_evidence_url
       or existing.observed_at is distinct from requested_observed_at then
      raise exception 'La identidad de credenciales ya tiene otra evidencia.';
    end if;
    recorded := existing;
  else
    select * into strict recorded
    from private.provider_credential_evidence where id = measurement_id;
  end if;

  objectives_met :=
    recorded.broker_region_scoped
    and recorded.workload_identity_verified
    and recorded.cross_organization_denied
    and recorded.cross_region_denied
    and recorded.previous_version_revoked
    and recorded.audit_redaction_verified;
  return jsonb_build_object(
    'id', recorded.id,
    'duplicate', inserted_rows = 0,
    'environment', recorded.environment,
    'dataRegion', recorded.data_region,
    'attestationId', recorded.attestation_id,
    'objectivesMet', objectives_met,
    'recordedAt', recorded.observed_at
  );
end;
$$;

create or replace function public.evaluate_provider_credential_readiness(
  requested_environment text default 'production',
  as_of timestamptz default clock_timestamp(),
  max_evidence_age interval default interval '1 day'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  required_regions text[];
  selected_source text;
  selected_attestation_id text;
  covered_regions text[];
  missing_regions text[];
  evidence_count integer;
  passing_count integer;
  consistent_evidence boolean;
  evaluation_status text;
begin
  if requested_environment not in ('staging', 'production') then
    raise exception 'El entorno de credenciales no es válido.';
  end if;
  if max_evidence_age < interval '5 minutes'
     or max_evidence_age > interval '32 days' then
    raise exception 'La vigencia debe estar entre 5 minutos y 32 días.';
  end if;
  required_regions := case
    when requested_environment = 'production'
      then array['south-america-west', 'north-america']
    else array['south-america-west']
  end;

  select evidence.source, evidence.attestation_id
  into selected_source, selected_attestation_id
  from private.provider_credential_evidence evidence
  where evidence.environment = requested_environment
    and evidence.observed_at > as_of - max_evidence_age
    and evidence.observed_at <= as_of
  order by evidence.observed_at desc limit 1;

  select
    coalesce(array_agg(evidence.data_region order by evidence.data_region),
      '{}'::text[]),
    count(*),
    count(*) filter (where
      evidence.broker_region_scoped
      and evidence.workload_identity_verified
      and evidence.cross_organization_denied
      and evidence.cross_region_denied
      and evidence.previous_version_revoked
      and evidence.audit_redaction_verified
      and evidence.bank_previous_version_sha256
        <> evidence.bank_active_version_sha256
      and evidence.tax_previous_version_sha256
        <> evidence.tax_active_version_sha256
      and evidence.bank_active_expires_at >= evidence.observed_at
        + interval '30 seconds'
      and evidence.tax_active_expires_at >= evidence.observed_at
        + interval '30 seconds'
    ),
    count(distinct evidence.evidence_digest) = 1
  into covered_regions, evidence_count, passing_count, consistent_evidence
  from private.provider_credential_evidence evidence
  where evidence.environment = requested_environment
    and evidence.source = selected_source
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
      or not consistent_evidence then 'breached'
    else 'healthy'
  end;
  return jsonb_build_object(
    'status', evaluation_status,
    'environment', requested_environment,
    'source', selected_source,
    'attestationId', selected_attestation_id,
    'evaluatedAt', as_of,
    'requiredRegions', to_jsonb(required_regions),
    'coveredRegions', to_jsonb(covered_regions),
    'missingRegions', to_jsonb(missing_regions),
    'consistentEvidence', consistent_evidence
  );
end;
$$;

create or replace function public.purge_provider_credential_evidence(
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
  perform set_config(
    'cobraclaro.provider_credential_retention', 'enabled', true
  );
  delete from private.provider_credential_evidence
  where observed_at < before_time;
  get diagnostics deleted_rows = row_count;
  perform set_config(
    'cobraclaro.provider_credential_retention', 'disabled', true
  );
  return deleted_rows;
end;
$$;

revoke all on function public.record_provider_credential_evidence(
  text, text, text, text, text, text, text, text,
  boolean, boolean, boolean, boolean, boolean, boolean,
  text, text, timestamptz, timestamptz,
  text, text, timestamptz, timestamptz, text, timestamptz
) from public, anon, authenticated;
grant execute on function public.record_provider_credential_evidence(
  text, text, text, text, text, text, text, text,
  boolean, boolean, boolean, boolean, boolean, boolean,
  text, text, timestamptz, timestamptz,
  text, text, timestamptz, timestamptz, text, timestamptz
) to service_role;
revoke all on function public.evaluate_provider_credential_readiness(
  text, timestamptz, interval
) from public, anon, authenticated;
grant execute on function public.evaluate_provider_credential_readiness(
  text, timestamptz, interval
) to service_role;
revoke all on function public.purge_provider_credential_evidence(timestamptz)
from public, anon, authenticated;
grant execute on function public.purge_provider_credential_evidence(timestamptz)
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
    'providerCredentials', public.evaluate_provider_credential_readiness(
      'production', as_of, interval '1 day'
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
