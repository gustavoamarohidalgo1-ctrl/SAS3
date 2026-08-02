\set ON_ERROR_STOP on

begin;

set local role service_role;

do $$
declare
  evaluation jsonb;
begin
  evaluation := public.evaluate_dr_readiness(
    'production',
    clock_timestamp(),
    interval '100 days'
  );
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or jsonb_array_length(evaluation -> 'missingRegions') <> 2 then
    raise exception 'DR sin simulacros afirmó preparación: %.', evaluation;
  end if;
end
$$;

do $$
declare
  incident_value timestamptz :=
    date_trunc('minute', clock_timestamp()) - interval '1 hour';
  newer_incident timestamptz :=
    date_trunc('minute', clock_timestamp()) - interval '30 minutes';
  result jsonb;
  evaluation jsonb;
  conflict_blocked boolean := false;
  future_blocked boolean := false;
begin
  result := public.record_dr_drill_evidence(
    'synthetic-dr-ci',
    'production',
    'south-america-west',
    'pitr',
    incident_value,
    incident_value - interval '2 minutes',
    incident_value + interval '1 minute',
    incident_value + interval '30 minutes',
    true,
    true,
    true,
    true,
    1000,
    5000000,
    'ci://architecture/dr/south/passing'
  );
  if (result ->> 'duplicate')::boolean
     or not (result ->> 'objectivesMet')::boolean
     or (result ->> 'rtoSeconds')::numeric <> 1800
     or (result ->> 'rpoSeconds')::numeric <> 120 then
    raise exception 'La evidencia DR sur no es correcta: %.', result;
  end if;

  perform public.record_dr_drill_evidence(
    'synthetic-dr-ci',
    'production',
    'north-america',
    'regional_failover',
    incident_value,
    incident_value - interval '4 minutes',
    incident_value + interval '2 minutes',
    incident_value + interval '45 minutes',
    true,
    true,
    true,
    true,
    1000,
    5000000,
    'ci://architecture/dr/north/passing'
  );

  result := public.record_dr_drill_evidence(
    'synthetic-dr-ci',
    'production',
    'south-america-west',
    'pitr',
    incident_value,
    incident_value - interval '2 minutes',
    incident_value + interval '1 minute',
    incident_value + interval '30 minutes',
    true,
    true,
    true,
    true,
    1000,
    5000000,
    'ci://architecture/dr/south/passing'
  );
  if not (result ->> 'duplicate')::boolean then
    raise exception 'La reingesta DR idempotente creó otra evidencia.';
  end if;

  begin
    perform public.record_dr_drill_evidence(
      'synthetic-dr-ci',
      'production',
      'south-america-west',
      'pitr',
      incident_value,
      incident_value - interval '2 minutes',
      incident_value + interval '1 minute',
      incident_value + interval '30 minutes',
      true,
      true,
      true,
      true,
      1001,
      5000000,
      'ci://architecture/dr/south/passing'
    );
  exception when others then
    conflict_blocked := true;
  end;
  if not conflict_blocked then
    raise exception 'La identidad DR aceptó evidencia contradictoria.';
  end if;

  begin
    perform public.record_dr_drill_evidence(
      'synthetic-dr-future',
      'staging',
      'south-america-west',
      'logical_dump',
      clock_timestamp(),
      clock_timestamp(),
      clock_timestamp(),
      clock_timestamp() + interval '1 day',
      false,
      true,
      true,
      true,
      1,
      1,
      'ci://architecture/dr/future'
    );
  exception when others then
    future_blocked := true;
  end;
  if not future_blocked then
    raise exception 'La evidencia DR aceptó una validación futura.';
  end if;

  evaluation := public.evaluate_dr_readiness(
    'production',
    clock_timestamp(),
    interval '100 days'
  );
  if evaluation ->> 'status' <> 'healthy'
     or jsonb_array_length(evaluation -> 'missingRegions') <> 0
     or jsonb_array_length(evaluation -> 'latestEvidence') <> 2 then
    raise exception 'La preparación DR saludable es incorrecta: %.',
      evaluation;
  end if;

  result := public.record_dr_drill_evidence(
    'synthetic-dr-ci-breach',
    'production',
    'north-america',
    'pitr',
    newer_incident,
    newer_incident - interval '10 minutes',
    newer_incident + interval '1 minute',
    newer_incident + interval '20 minutes',
    false,
    true,
    true,
    true,
    1000,
    5000000,
    'ci://architecture/dr/north/breach'
  );
  if (result ->> 'objectivesMet')::boolean
     or (result ->> 'rpoSeconds')::numeric <> 600 then
    raise exception 'Una brecha DR se marcó aprobada: %.', result;
  end if;

  evaluation := public.evaluate_dr_readiness(
    'production',
    clock_timestamp(),
    interval '100 days'
  );
  if evaluation ->> 'status' <> 'breached' then
    raise exception 'La evidencia DR más reciente no abrió brecha: %.',
      evaluation;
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
    update private.dr_drill_evidence
    set evidence_url = 'ci://architecture/dr/tampered';
  exception when others then
    mutation_blocked := true;
  end;
  if not mutation_blocked then
    raise exception 'La evidencia DR pudo modificarse.';
  end if;

  select count(*) into sensitive_columns
  from information_schema.columns
  where table_schema = 'private'
    and table_name = 'dr_drill_evidence'
    and column_name in (
      'organization_id', 'user_id', 'client_id', 'actor_id',
      'contact_email', 'tax_id', 'request_body', 'response_body'
    );
  if sensitive_columns <> 0 then
    raise exception 'La evidencia DR contiene columnas sensibles.';
  end if;

  if has_schema_privilege('authenticated', 'private', 'USAGE')
     or has_function_privilege(
       'authenticated',
       'public.evaluate_dr_readiness(text,timestamp with time zone,interval)',
       'EXECUTE'
     )
     or has_function_privilege(
       'authenticated',
       'public.record_dr_drill_evidence(text,text,text,text,timestamp with time zone,timestamp with time zone,timestamp with time zone,timestamp with time zone,boolean,boolean,boolean,boolean,bigint,bigint,text)',
       'EXECUTE'
     ) then
    raise exception 'authenticated accede a evidencia DR privada.';
  end if;
end
$$;

insert into private.dr_drill_evidence (
  source, environment, data_region, recovery_mode, incident_at,
  recovery_point_at, recovery_started_at, service_validated_at,
  backup_encrypted, integrity_verified, isolation_verified,
  application_smoke_verified, dataset_organization_count,
  dataset_invoice_count, evidence_url
)
values (
  'retention-dr-test',
  'ci',
  'south-america-west',
  'logical_dump',
  clock_timestamp() - interval '2556 days',
  clock_timestamp() - interval '2556 days 1 minute',
  clock_timestamp() - interval '2556 days' + interval '1 minute',
  clock_timestamp() - interval '2556 days' + interval '2 minutes',
  false,
  true,
  true,
  true,
  1,
  1,
  'ci://architecture/dr/retention'
);

set local role service_role;
do $$
begin
  if public.purge_dr_drill_evidence(
    clock_timestamp() - interval '2555 days'
  ) <> 1 then
    raise exception 'La retención DR no eliminó exactamente una evidencia.';
  end if;
end
$$;

reset role;
do $$
begin
  if exists (
    select 1
    from private.dr_drill_evidence
    where source = 'retention-dr-test'
  ) then
    raise exception 'La evidencia DR vencida sobrevivió a retención.';
  end if;
end
$$;

rollback;
