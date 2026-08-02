\set ON_ERROR_STOP on

begin;

set local role service_role;

do $$
declare
  evaluation jsonb;
begin
  evaluation := public.evaluate_release_readiness(
    'production', clock_timestamp(), interval '8 days'
  );
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or jsonb_array_length(evaluation -> 'missingRegions') <> 2
     or (evaluation ->> 'weeklyTargetMet')::boolean then
    raise exception 'Una producción sin releases afirmó preparación: %.',
      evaluation;
  end if;
end
$$;

do $$
declare
  probe_end timestamptz :=
    date_trunc('second', clock_timestamp()) - interval '1 minute';
  probe_start timestamptz := probe_end - interval '20 minutes';
  deploy_start timestamptz := probe_end - interval '15 minutes';
  deploy_end timestamptz := probe_end - interval '10 minutes';
  previous_digest text := repeat('a', 64);
  candidate_digest text := repeat('b', 64);
  result jsonb;
  evaluation jsonb;
  conflict_blocked boolean := false;
begin
  result := public.record_release_evidence(
    'synthetic-release-ci', 'production', 'south-america-west',
    'release-2031.1', previous_digest, candidate_digest,
    'canary', 'expand', probe_start, deploy_start, deploy_end, probe_end,
    2000, 2000, 0, 20, 100, 180, 0, 0, true, true, true,
    'ci://architecture/release/2031.1/south'
  );
  if (result ->> 'duplicate')::boolean
     or not (result ->> 'releasePassed')::boolean
     or (result ->> 'availabilityPercent')::numeric <> 100
     or (result ->> 'probeSeconds')::numeric <> 1200 then
    raise exception 'La evidencia sur saludable es incorrecta: %.', result;
  end if;

  result := public.record_release_evidence(
    'synthetic-release-ci', 'production', 'south-america-west',
    'release-2031.1', previous_digest, candidate_digest,
    'canary', 'expand', probe_start, deploy_start, deploy_end, probe_end,
    2000, 2000, 0, 20, 100, 180, 0, 0, true, true, true,
    'ci://architecture/release/2031.1/south'
  );
  if not (result ->> 'duplicate')::boolean then
    raise exception 'La reingesta de release creó otra evidencia.';
  end if;

  begin
    perform public.record_release_evidence(
      'synthetic-release-ci', 'production', 'south-america-west',
      'release-2031.1', previous_digest, candidate_digest,
      'canary', 'expand', probe_start, deploy_start, deploy_end, probe_end,
      2001, 2001, 0, 20, 100, 180, 0, 0, true, true, true,
      'ci://architecture/release/2031.1/south'
    );
  exception when others then
    conflict_blocked := true;
  end;
  if not conflict_blocked then
    raise exception 'La identidad de release aceptó evidencia contradictoria.';
  end if;

  evaluation := public.evaluate_release_readiness(
    'production', clock_timestamp(), interval '8 days'
  );
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or jsonb_array_length(evaluation -> 'missingRegions') <> 1 then
    raise exception 'Una sola región afirmó release regional: %.', evaluation;
  end if;

  perform public.record_release_evidence(
    'synthetic-release-ci', 'production', 'north-america',
    'release-2031.1', previous_digest, candidate_digest,
    'canary', 'expand', probe_start, deploy_start, deploy_end, probe_end,
    2000, 1999, 1, 22, 110, 190, 0, 1, true, true, true,
    'ci://architecture/release/2031.1/north'
  );
  evaluation := public.evaluate_release_readiness(
    'production', clock_timestamp(), interval '8 days'
  );
  if evaluation ->> 'status' <> 'healthy'
     or not (evaluation ->> 'weeklyTargetMet')::boolean
     or not (evaluation ->> 'consistentArtifacts')::boolean
     or jsonb_array_length(evaluation -> 'missingRegions') <> 0
     or jsonb_array_length(evaluation -> 'latestEvidence') <> 2 then
    raise exception 'La release regional saludable es incorrecta: %.',
      evaluation;
  end if;
end
$$;

do $$
declare
  probe_end timestamptz :=
    date_trunc('second', clock_timestamp()) - interval '30 seconds';
  probe_start timestamptz := probe_end - interval '20 minutes';
  deploy_start timestamptz := probe_end - interval '15 minutes';
  deploy_end timestamptz := probe_end - interval '10 minutes';
  evaluation jsonb;
begin
  perform public.record_release_evidence(
    'synthetic-release-breach', 'production', 'south-america-west',
    'release-2031.2', repeat('b', 64), repeat('c', 64),
    'blue_green', 'none', probe_start, deploy_start, deploy_end, probe_end,
    2000, 2000, 0, 20, 100, 180, 0, 0, true, true, true,
    'ci://architecture/release/2031.2/south'
  );
  perform public.record_release_evidence(
    'synthetic-release-breach', 'production', 'north-america',
    'release-2031.2', repeat('b', 64), repeat('c', 64),
    'blue_green', 'none', probe_start, deploy_start, deploy_end, probe_end,
    2000, 1980, 20, 20, 420, 600, 4.5, 4, true, true, false,
    'ci://architecture/release/2031.2/north'
  );
  evaluation := public.evaluate_release_readiness(
    'production', clock_timestamp(), interval '8 days'
  );
  if evaluation ->> 'status' <> 'breached'
     or (evaluation ->> 'weeklyTargetMet')::boolean then
    raise exception 'Una interrupción no abrió brecha: %.', evaluation;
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
    update private.release_evidence set p95_ms = p95_ms + 1;
  exception when others then
    mutation_blocked := true;
  end;
  if not mutation_blocked then
    raise exception 'La evidencia de release pudo modificarse.';
  end if;

  select count(*) into sensitive_columns
  from information_schema.columns
  where table_schema = 'private'
    and table_name = 'release_evidence'
    and column_name in (
      'organization_id', 'user_id', 'client_id', 'actor_id', 'api_key',
      'contact_email', 'tax_id', 'request_body', 'response_body'
    );
  if sensitive_columns <> 0 then
    raise exception 'La evidencia de release contiene columnas sensibles.';
  end if;
  if has_schema_privilege('authenticated', 'private', 'USAGE')
     or has_function_privilege(
       'authenticated',
       'public.evaluate_release_readiness(text,timestamp with time zone,interval)',
       'EXECUTE'
     )
     or has_function_privilege(
       'authenticated',
       'public.record_release_evidence(text,text,text,text,text,text,text,text,timestamp with time zone,timestamp with time zone,timestamp with time zone,timestamp with time zone,bigint,bigint,bigint,numeric,numeric,numeric,numeric,integer,boolean,boolean,boolean,text)',
       'EXECUTE'
     ) then
    raise exception 'authenticated accede a evidencia privada de release.';
  end if;
end
$$;

insert into private.release_evidence (
  source, environment, data_region, release_id,
  previous_artifact_digest, candidate_artifact_digest,
  deployment_strategy, migration_mode, probe_started_at,
  deployment_started_at, deployment_completed_at, probe_ended_at,
  request_count, successful_request_count, failed_request_count,
  p50_ms, p95_ms, p99_ms, interruption_seconds,
  max_consecutive_failures, smoke_verified,
  backward_compatibility_verified, rollback_verified, evidence_url,
  observed_at
)
values (
  'retention-release-test', 'ci', 'south-america-west',
  'release-retention-test', repeat('d', 64), repeat('e', 64),
  'rolling', 'none',
  clock_timestamp() - interval '402 days 20 seconds',
  clock_timestamp() - interval '402 days 15 seconds',
  clock_timestamp() - interval '402 days 10 seconds',
  clock_timestamp() - interval '402 days',
  20, 20, 0, 1, 2, 3, 0, 0, true, true, true,
  'ci://architecture/release/retention',
  clock_timestamp() - interval '402 days'
);

set local role service_role;
do $$
begin
  if public.purge_release_evidence(
    clock_timestamp() - interval '400 days'
  ) <> 1 then
    raise exception 'La retención no eliminó exactamente una release.';
  end if;
end
$$;

rollback;
