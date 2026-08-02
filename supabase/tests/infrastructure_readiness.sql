\set ON_ERROR_STOP on

begin;

set local role service_role;

do $$
declare
  evaluation jsonb;
begin
  evaluation := public.evaluate_infrastructure_readiness(
    'production', clock_timestamp(), interval '31 days'
  );
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or jsonb_array_length(evaluation -> 'missingRegions') <> 2 then
    raise exception 'Una topología vacía afirmó preparación: %.', evaluation;
  end if;
end
$$;

do $$
declare
  observed timestamptz :=
    date_trunc('second', clock_timestamp()) - interval '10 minutes';
  digest text := repeat('a', 64);
  result jsonb;
  evaluation jsonb;
  conflict_blocked boolean := false;
begin
  result := public.record_infrastructure_topology_evidence(
    'synthetic-topology-ci', 'production', 'south-america-west',
    'topology-2031.1', digest, 'compute-port-v1', 'database-port-v1',
    3, 2, true, true, true, true, true, true, true,
    'ci://architecture/topology/2031.1/south', observed
  );
  if (result ->> 'duplicate')::boolean
     or not (result ->> 'objectivesMet')::boolean then
    raise exception 'La atestación sur saludable es incorrecta: %.', result;
  end if;

  result := public.record_infrastructure_topology_evidence(
    'synthetic-topology-ci', 'production', 'south-america-west',
    'topology-2031.1', digest, 'compute-port-v1', 'database-port-v1',
    3, 2, true, true, true, true, true, true, true,
    'ci://architecture/topology/2031.1/south', observed
  );
  if not (result ->> 'duplicate')::boolean then
    raise exception 'La reingesta de topología creó otra evidencia.';
  end if;

  begin
    perform public.record_infrastructure_topology_evidence(
      'synthetic-topology-ci', 'production', 'south-america-west',
      'topology-2031.1', digest, 'compute-port-v1', 'database-port-v1',
      1, 2, true, true, true, true, true, true, true,
      'ci://architecture/topology/2031.1/south', observed
    );
  exception when others then
    conflict_blocked := true;
  end;
  if not conflict_blocked then
    raise exception 'La identidad de topología aceptó otra evidencia.';
  end if;

  evaluation := public.evaluate_infrastructure_readiness(
    'production', clock_timestamp(), interval '31 days'
  );
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or jsonb_array_length(evaluation -> 'missingRegions') <> 1 then
    raise exception 'Una región afirmó topología regional: %.', evaluation;
  end if;

  perform public.record_infrastructure_topology_evidence(
    'synthetic-topology-ci', 'production', 'north-america',
    'topology-2031.1', digest, 'compute-port-v1', 'database-port-v1',
    2, 2, true, true, true, true, true, true, true,
    'ci://architecture/topology/2031.1/north', observed
  );
  evaluation := public.evaluate_infrastructure_readiness(
    'production', clock_timestamp(), interval '31 days'
  );
  if evaluation ->> 'status' <> 'healthy'
     or not (evaluation ->> 'consistentTopology')::boolean
     or jsonb_array_length(evaluation -> 'latestEvidence') <> 2 then
    raise exception 'La topología saludable es incorrecta: %.', evaluation;
  end if;
end
$$;

do $$
declare
  observed timestamptz :=
    date_trunc('second', clock_timestamp()) - interval '5 minutes';
  evaluation jsonb;
begin
  perform public.record_infrastructure_topology_evidence(
    'synthetic-topology-breach', 'production', 'south-america-west',
    'topology-2031.2', repeat('b', 64), 'compute-port-v1',
    'database-port-v1', 2, 2, true, true, true, true, true, true, true,
    'ci://architecture/topology/2031.2/south', observed
  );
  perform public.record_infrastructure_topology_evidence(
    'synthetic-topology-breach', 'production', 'north-america',
    'topology-2031.2', repeat('b', 64), 'compute-port-v1',
    'database-port-v1', 2, 1, true, false, true, true, true, true, true,
    'ci://architecture/topology/2031.2/north', observed
  );
  evaluation := public.evaluate_infrastructure_readiness(
    'production', clock_timestamp(), interval '31 days'
  );
  if evaluation ->> 'status' <> 'breached' then
    raise exception 'Una topología de una zona no abrió brecha: %.', evaluation;
  end if;
end
$$;

do $$
declare
  observed timestamptz :=
    date_trunc('second', clock_timestamp()) - interval '1 minute';
  evaluation jsonb;
begin
  perform public.record_infrastructure_topology_evidence(
    'synthetic-topology-drift', 'production', 'south-america-west',
    'topology-2031.3', repeat('c', 64), 'compute-port-v1',
    'database-port-v1', 2, 2, true, true, true, true, true, true, true,
    'ci://architecture/topology/2031.3/south', observed
  );
  perform public.record_infrastructure_topology_evidence(
    'synthetic-topology-drift', 'production', 'north-america',
    'topology-2031.3', repeat('d', 64), 'compute-port-v1',
    'database-port-v1', 2, 2, true, true, true, true, true, true, true,
    'ci://architecture/topology/2031.3/north', observed
  );
  evaluation := public.evaluate_infrastructure_readiness(
    'production', clock_timestamp(), interval '31 days'
  );
  if evaluation ->> 'status' <> 'breached'
     or (evaluation ->> 'consistentTopology')::boolean then
    raise exception 'La deriva regional no abrió brecha: %.', evaluation;
  end if;
end
$$;

reset role;

do $$
declare
  mutation_blocked boolean := false;
  sensitive_columns integer;
begin
  begin
    update private.infrastructure_topology_evidence
    set api_zone_count = api_zone_count + 1;
  exception when others then
    mutation_blocked := true;
  end;
  if not mutation_blocked then
    raise exception 'La evidencia de topología pudo modificarse.';
  end if;

  select count(*) into sensitive_columns
  from information_schema.columns
  where table_schema = 'private'
    and table_name = 'infrastructure_topology_evidence'
    and column_name in (
      'organization_id', 'user_id', 'client_id', 'actor_id', 'api_key',
      'contact_email', 'tax_id', 'request_body', 'response_body', 'secret'
    );
  if sensitive_columns <> 0 then
    raise exception 'La evidencia de topología contiene datos sensibles.';
  end if;
  if has_schema_privilege('authenticated', 'private', 'USAGE')
     or has_function_privilege(
       'authenticated',
       'public.evaluate_infrastructure_readiness(text,timestamp with time zone,interval)',
       'EXECUTE'
     )
     or has_function_privilege(
       'authenticated',
       'public.record_infrastructure_topology_evidence(text,text,text,text,text,text,text,integer,integer,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text,timestamp with time zone)',
       'EXECUTE'
     ) then
    raise exception 'authenticated accede a evidencia de topología.';
  end if;
end
$$;

insert into private.infrastructure_topology_evidence (
  source, environment, data_region, attestation_id, topology_digest,
  compute_provider, database_provider, api_zone_count, database_zone_count,
  load_balancer_health_verified, database_ha_verified, pitr_enabled,
  backups_encrypted, private_networking_enabled, secrets_region_scoped,
  data_residency_verified, evidence_url, observed_at
)
values (
  'retention-topology-test', 'staging', 'south-america-west',
  'topology-retention', repeat('e', 64), 'compute-port-v1',
  'database-port-v1', 2, 2, true, true, true, true, true, true, true,
  'ci://architecture/topology/retention',
  clock_timestamp() - interval '2556 days'
);

set local role service_role;
do $$
begin
  if public.purge_infrastructure_topology_evidence(
    clock_timestamp() - interval '2555 days'
  ) <> 1 then
    raise exception 'La retención no eliminó una topología.';
  end if;
end
$$;

rollback;
