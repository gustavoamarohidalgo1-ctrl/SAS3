-- migration-mode: expand
-- description: Identidad regional inmutable y rechazo de colocación cruzada.

create table private.deployment_identity (
  singleton boolean primary key default true check (singleton),
  environment text not null
    check (environment in ('ci', 'staging', 'production')),
  data_region text not null
    check (data_region in ('south-america-west', 'north-america')),
  deployment_id text not null
    check (deployment_id ~ '^[a-z0-9][a-z0-9._-]{2,127}$'),
  configured_at timestamptz not null default clock_timestamp()
);

revoke all on private.deployment_identity from public, anon, authenticated;
revoke all on private.deployment_identity from service_role;

create or replace function private.protect_deployment_identity()
returns trigger
language plpgsql
set search_path = private
as $$
begin
  raise exception 'La identidad regional del despliegue es inmutable.';
end;
$$;

create trigger deployment_identity_is_immutable
before update or delete on private.deployment_identity
for each row execute function private.protect_deployment_identity();

create or replace function public.configure_deployment_identity(
  requested_environment text,
  requested_data_region text,
  requested_deployment_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  existing private.deployment_identity%rowtype;
  recorded private.deployment_identity%rowtype;
  misplaced_organizations bigint;
begin
  perform pg_advisory_xact_lock(
    hashtextextended('cobraclaro.deployment_identity', 0)
  );
  if requested_environment not in ('ci', 'staging', 'production') then
    raise exception 'El entorno del despliegue no es válido.';
  end if;
  if requested_deployment_id
       !~ '^[a-z0-9][a-z0-9._-]{2,127}$' then
    raise exception 'El identificador del despliegue no es válido.';
  end if;
  if not exists (
    select 1
    from public.country_packs
    where data_region = requested_data_region
  ) then
    raise exception 'La región no pertenece al catálogo de países.';
  end if;

  select count(*)
  into misplaced_organizations
  from public.organizations
  where data_region <> requested_data_region;
  if misplaced_organizations > 0 then
    raise exception
      'Existen % organizaciones fuera de la región solicitada.',
      misplaced_organizations;
  end if;

  select *
  into existing
  from private.deployment_identity
  where singleton;
  if found then
    if existing.environment is distinct from requested_environment
       or existing.data_region is distinct from requested_data_region
       or existing.deployment_id is distinct from requested_deployment_id then
      raise exception 'El despliegue ya tiene otra identidad regional.';
    end if;
    recorded := existing;
  else
    insert into private.deployment_identity (
      singleton, environment, data_region, deployment_id
    )
    values (
      true, requested_environment, requested_data_region,
      requested_deployment_id
    )
    returning * into recorded;
  end if;

  return jsonb_build_object(
    'environment', recorded.environment,
    'dataRegion', recorded.data_region,
    'deploymentId', recorded.deployment_id,
    'duplicate', existing.singleton is not null,
    'configuredAt', recorded.configured_at
  );
end;
$$;

create or replace function private.enforce_organization_deployment_region()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  expected_region text;
begin
  perform pg_advisory_xact_lock(
    hashtextextended('cobraclaro.deployment_identity', 0)
  );
  select data_region
  into expected_region
  from private.deployment_identity
  where singleton;
  if expected_region is not null and new.data_region <> expected_region then
    raise exception
      'La organización pertenece a %, pero este despliegue opera en %.',
      new.data_region, expected_region
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger organizations_match_deployment_region
before insert or update of country_code, data_region on public.organizations
for each row execute function private.enforce_organization_deployment_region();

create or replace function public.evaluate_deployment_placement(
  requested_environment text default 'production'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  identity private.deployment_identity%rowtype;
  organization_count bigint;
  misplaced_count bigint;
  evaluation_status text;
begin
  if requested_environment not in ('ci', 'staging', 'production') then
    raise exception 'El entorno del despliegue no es válido.';
  end if;
  select *
  into identity
  from private.deployment_identity
  where singleton;
  if not found then
    return jsonb_build_object(
      'status', 'insufficient_evidence',
      'environment', requested_environment,
      'reason', 'deployment_identity_missing'
    );
  end if;

  select
    count(*),
    count(*) filter (where data_region <> identity.data_region)
  into organization_count, misplaced_count
  from public.organizations;
  evaluation_status := case
    when identity.environment <> requested_environment then 'breached'
    when misplaced_count > 0 then 'breached'
    else 'healthy'
  end;
  return jsonb_build_object(
    'status', evaluation_status,
    'environment', requested_environment,
    'configuredEnvironment', identity.environment,
    'dataRegion', identity.data_region,
    'deploymentId', identity.deployment_id,
    'organizationCount', organization_count,
    'misplacedOrganizationCount', misplaced_count,
    'configuredAt', identity.configured_at
  );
end;
$$;

revoke all on function public.configure_deployment_identity(text, text, text)
from public, anon, authenticated;
grant execute on function public.configure_deployment_identity(text, text, text)
to service_role;
revoke all on function public.evaluate_deployment_placement(text)
from public, anon, authenticated;
grant execute on function public.evaluate_deployment_placement(text)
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
    'regionalPlacement', public.evaluate_deployment_placement('production'),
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
