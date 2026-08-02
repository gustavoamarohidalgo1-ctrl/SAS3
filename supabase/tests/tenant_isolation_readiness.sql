\set ON_ERROR_STOP on

begin;

set local role service_role;

do $$
declare
  evaluation jsonb;
  snapshot jsonb;
begin
  snapshot := public.tenant_isolation_policy_snapshot();
  if snapshot ->> 'policyDigest' !~ '^[0-9a-f]{64}$'
     or (snapshot ->> 'rlsTableCount')::integer <= 0
     or snapshot ->> 'rlsTableCount'
       <> snapshot ->> 'rlsEnabledTableCount'
     or (snapshot ->> 'policyCount')::integer <= 0
     or snapshot <> public.tenant_isolation_policy_snapshot() then
    raise exception 'La huella RLS autoritativa es inválida: %.', snapshot;
  end if;
  evaluation := public.evaluate_tenant_isolation_readiness(
    'production', clock_timestamp(), interval '31 days'
  );
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or jsonb_array_length(evaluation -> 'missingRegions') <> 2 then
    raise exception 'Aislamiento sin evidencia afirmó preparación: %.',
      evaluation;
  end if;
end
$$;

do $$
declare
  observed timestamptz :=
    date_trunc('second', clock_timestamp()) - interval '10 minutes';
  snapshot jsonb := public.tenant_isolation_policy_snapshot();
  digest text := snapshot ->> 'policyDigest';
  table_count integer := (snapshot ->> 'rlsTableCount')::integer;
  result jsonb;
  evaluation jsonb;
  conflict_blocked boolean := false;
begin
  result := public.record_tenant_isolation_evidence(
    'synthetic-isolation-ci', 'production', 'south-america-west',
    'isolation-2031.1', digest, table_count, table_count, 12, 2, 0, 0, 0,
    true, true, 'ci://architecture/isolation/2031.1/south', observed
  );
  if (result ->> 'duplicate')::boolean
     or not (result ->> 'objectivesMet')::boolean then
    raise exception 'La evaluación sur saludable es incorrecta: %.', result;
  end if;

  result := public.record_tenant_isolation_evidence(
    'synthetic-isolation-ci', 'production', 'south-america-west',
    'isolation-2031.1', digest, table_count, table_count, 12, 2, 0, 0, 0,
    true, true, 'ci://architecture/isolation/2031.1/south', observed
  );
  if not (result ->> 'duplicate')::boolean then
    raise exception 'La reingesta de aislamiento creó otra evidencia.';
  end if;

  begin
    perform public.record_tenant_isolation_evidence(
      'synthetic-isolation-ci', 'production', 'south-america-west',
      'isolation-2031.1', digest, table_count, table_count - 1, 12, 2, 0, 0, 0,
      true, true, 'ci://architecture/isolation/2031.1/south', observed
    );
  exception when others then
    conflict_blocked := true;
  end;
  if not conflict_blocked then
    raise exception 'La identidad de aislamiento aceptó otros resultados.';
  end if;

  evaluation := public.evaluate_tenant_isolation_readiness(
    'production', clock_timestamp(), interval '31 days'
  );
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or jsonb_array_length(evaluation -> 'missingRegions') <> 1 then
    raise exception 'Una región afirmó aislamiento regional: %.', evaluation;
  end if;

  perform public.record_tenant_isolation_evidence(
    'synthetic-isolation-ci', 'production', 'north-america',
    'isolation-2031.1', digest, table_count, table_count, 12, 2, 0, 0, 0,
    true, true, 'ci://architecture/isolation/2031.1/north', observed
  );
  evaluation := public.evaluate_tenant_isolation_readiness(
    'production', clock_timestamp(), interval '31 days'
  );
  if evaluation ->> 'status' <> 'healthy'
     or not (evaluation ->> 'consistentPolicy')::boolean
     or jsonb_array_length(evaluation -> 'latestEvidence') <> 2 then
    raise exception 'El aislamiento regional saludable es incorrecto: %.',
      evaluation;
  end if;
end
$$;

do $$
declare
  observed timestamptz :=
    date_trunc('second', clock_timestamp()) - interval '5 minutes';
  evaluation jsonb;
begin
  perform public.record_tenant_isolation_evidence(
    'synthetic-isolation-breach', 'production', 'south-america-west',
    'isolation-2031.2', repeat('b', 64), 33, 33, 12, 2, 0, 0, 0,
    true, true, 'ci://architecture/isolation/2031.2/south', observed
  );
  perform public.record_tenant_isolation_evidence(
    'synthetic-isolation-breach', 'production', 'north-america',
    'isolation-2031.2', repeat('b', 64), 33, 33, 12, 2, 1, 0, 0,
    true, true, 'ci://architecture/isolation/2031.2/north', observed
  );
  evaluation := public.evaluate_tenant_isolation_readiness(
    'production', clock_timestamp(), interval '31 days'
  );
  if evaluation ->> 'status' <> 'breached' then
    raise exception 'Una lectura cruzada no abrió brecha: %.', evaluation;
  end if;
end
$$;

do $$
declare
  observed timestamptz :=
    date_trunc('second', clock_timestamp()) - interval '1 minute';
  evaluation jsonb;
begin
  perform public.record_tenant_isolation_evidence(
    'synthetic-isolation-drift', 'production', 'south-america-west',
    'isolation-2031.3', repeat('c', 64), 33, 33, 12, 2, 0, 0, 0,
    true, true, 'ci://architecture/isolation/2031.3/south', observed
  );
  perform public.record_tenant_isolation_evidence(
    'synthetic-isolation-drift', 'production', 'north-america',
    'isolation-2031.3', repeat('d', 64), 33, 33, 12, 2, 0, 0, 0,
    true, true, 'ci://architecture/isolation/2031.3/north', observed
  );
  evaluation := public.evaluate_tenant_isolation_readiness(
    'production', clock_timestamp(), interval '31 days'
  );
  if evaluation ->> 'status' <> 'breached'
     or (evaluation ->> 'consistentPolicy')::boolean then
    raise exception 'La deriva de políticas no abrió brecha: %.', evaluation;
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
    update private.tenant_isolation_evidence
    set unauthorized_read_count = unauthorized_read_count + 1;
  exception when others then
    mutation_blocked := true;
  end;
  if not mutation_blocked then
    raise exception 'La evidencia de aislamiento pudo modificarse.';
  end if;

  select count(*) into sensitive_columns
  from information_schema.columns
  where table_schema = 'private'
    and table_name = 'tenant_isolation_evidence'
    and column_name in (
      'organization_id', 'user_id', 'client_id', 'actor_id', 'api_key',
      'contact_email', 'tax_id', 'request_body', 'response_body', 'secret'
    );
  if sensitive_columns <> 0 then
    raise exception 'La evidencia de aislamiento contiene datos sensibles.';
  end if;
  if has_schema_privilege('authenticated', 'private', 'USAGE')
     or has_function_privilege(
       'authenticated',
       'public.evaluate_tenant_isolation_readiness(text,timestamp with time zone,interval)',
       'EXECUTE'
     )
     or has_function_privilege(
       'authenticated',
       'public.record_tenant_isolation_evidence(text,text,text,text,text,integer,integer,integer,integer,bigint,bigint,bigint,boolean,boolean,text,timestamp with time zone)',
       'EXECUTE'
     )
     or has_function_privilege(
       'authenticated',
       'public.tenant_isolation_policy_snapshot()',
       'EXECUTE'
     ) then
    raise exception 'authenticated accede a evidencia de aislamiento.';
  end if;
end
$$;

insert into private.tenant_isolation_evidence (
  source, environment, data_region, assessment_id, policy_digest,
  rls_table_count, tested_table_count, tested_rpc_count, tenant_pair_count,
  unauthorized_read_count, unauthorized_write_count,
  unauthorized_financial_mutation_count, privileged_bypass_reviewed,
  api_tenant_selector_rejected, evidence_url, observed_at
)
values (
  'retention-isolation-test', 'staging', 'south-america-west',
  'isolation-retention', repeat('e', 64), 33, 33, 12, 2, 0, 0, 0,
  true, true, 'ci://architecture/isolation/retention',
  clock_timestamp() - interval '2556 days'
);

set local role service_role;
do $$
begin
  if public.purge_tenant_isolation_evidence(
    clock_timestamp() - interval '2555 days'
  ) <> 1 then
    raise exception 'La retención no eliminó una evidencia de aislamiento.';
  end if;
end
$$;

rollback;
