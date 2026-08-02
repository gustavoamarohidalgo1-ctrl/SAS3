\set ON_ERROR_STOP on

begin;

set local role service_role;

do $$
declare
  evaluation jsonb;
begin
  evaluation := public.evaluate_api_slo(clock_timestamp(), interval '1 hour');
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or (evaluation ->> 'requestCount')::bigint <> 0 then
    raise exception 'Un SLO sin datos afirmó evidencia: %.', evaluation;
  end if;
end
$$;

do $$
declare
  evaluation jsonb;
  stale_window_end timestamptz :=
    date_trunc('minute', clock_timestamp()) - interval '3 hours 5 minutes';
begin
  perform public.record_api_slo_window(
    'synthetic-ci-stale',
    'PE',
    'south-america-west',
    'portfolio',
    'api_key',
    stale_window_end - interval '5 minutes',
    stale_window_end,
    10,
    10,
    0,
    0,
    0,
    5,
    10,
    20,
    'ci://architecture/slo/stale'
  );
  evaluation := public.evaluate_api_slo(
    clock_timestamp(),
    interval '6 hours'
  );
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or jsonb_array_length(evaluation -> 'missingSeries') <> 39
     or jsonb_array_length(evaluation -> 'staleSeries') <> 1
     or (evaluation ->> 'evidenceFresh')::boolean then
    raise exception 'Una serie obsoleta afirmó cobertura: %.', evaluation;
  end if;
end
$$;

do $$
declare
  country_code text;
  resource_name text;
  authentication_type text;
  bucket_number integer;
  window_end_value timestamptz :=
    date_trunc('minute', clock_timestamp()) - interval '1 minute';
  window_start_value timestamptz := window_end_value - interval '5 minutes';
  result jsonb;
  evaluation jsonb;
  conflict_blocked boolean := false;
begin
  foreach country_code in array array['PE', 'CO', 'EC', 'CL', 'MX']
  loop
    foreach resource_name in array
      array['portfolio', 'client-risks', 'invoices', 'clients']
    loop
      foreach authentication_type in array array['jwt', 'api_key']
      loop
        result := public.record_api_slo_window(
          'synthetic-ci',
          country_code,
          case
            when country_code = 'MX' then 'north-america'
            else 'south-america-west'
          end,
          resource_name,
          authentication_type,
          window_start_value,
          window_end_value,
          100000,
          100000,
          0,
          0,
          0,
          90,
          250,
          280,
          'ci://architecture/slo/healthy'
        );
        if (result ->> 'duplicate')::boolean then
          raise exception 'La primera ventana de %/%/% se marcó duplicada.',
            country_code, resource_name, authentication_type;
        end if;
      end loop;
    end loop;
  end loop;

  evaluation := public.evaluate_api_slo(
    clock_timestamp(),
    interval '1 hour'
  );
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or jsonb_array_length(evaluation -> 'missingSeries') <> 0
     or jsonb_array_length(evaluation -> 'undercoveredSeries') <> 40
     or (evaluation ->> 'coveragePercent')::numeric <> 25
     or (evaluation ->> 'evidenceFresh')::boolean then
    raise exception 'Una sola muestra por serie afirmó una hora: %.',
      evaluation;
  end if;

  for bucket_number in 1..3
  loop
    foreach country_code in array array['PE', 'CO', 'EC', 'CL', 'MX']
    loop
      foreach resource_name in array
        array['portfolio', 'client-risks', 'invoices', 'clients']
      loop
        foreach authentication_type in array array['jwt', 'api_key']
        loop
          perform public.record_api_slo_window(
            'synthetic-ci',
            country_code,
            case
              when country_code = 'MX' then 'north-america'
              else 'south-america-west'
            end,
            resource_name,
            authentication_type,
            window_start_value - bucket_number * interval '15 minutes',
            window_end_value - bucket_number * interval '15 minutes',
            100000,
            100000,
            0,
            0,
            0,
            90,
            250,
            280,
            'ci://architecture/slo/healthy'
          );
        end loop;
      end loop;
    end loop;
  end loop;

  result := public.record_api_slo_window(
    'synthetic-ci',
    'PE',
    'south-america-west',
    'portfolio',
    'api_key',
    window_start_value,
    window_end_value,
    100000,
    100000,
    0,
    0,
    0,
    90,
    250,
    280,
    'ci://architecture/slo/healthy'
  );
  if not (result ->> 'duplicate')::boolean then
    raise exception 'La reingesta idempotente creó otra ventana.';
  end if;

  begin
    perform public.record_api_slo_window(
      'synthetic-ci',
      'PE',
      'south-america-west',
      'portfolio',
      'api_key',
      window_start_value,
      window_end_value,
      100001,
      100001,
      0,
      0,
      0,
      90,
      250,
      280,
      'ci://architecture/slo/healthy'
    );
  exception when others then
    conflict_blocked := true;
  end;
  if not conflict_blocked then
    raise exception 'La misma identidad SLI aceptó métricas diferentes.';
  end if;

  evaluation := public.evaluate_api_slo(
    clock_timestamp(),
    interval '1 hour'
  );
  if evaluation ->> 'status' <> 'healthy'
     or (evaluation ->> 'availabilityPercent')::numeric <> 100
     or (evaluation ->> 'worstWindowP95Ms')::numeric <> 250
     or (evaluation ->> 'burnRate')::numeric <> 0
     or (evaluation ->> 'errorBudgetConsumedPercent')::numeric <> 0
     or (evaluation ->> 'requiredSeriesCount')::integer <> 40
     or jsonb_array_length(evaluation -> 'missingSeries') <> 0
     or jsonb_array_length(evaluation -> 'staleSeries') <> 0
     or jsonb_array_length(evaluation -> 'undercoveredSeries') <> 0
     or (evaluation ->> 'expectedBucketsPerSeries')::integer <> 4
     or (evaluation ->> 'minimumRequiredBucketsPerSeries')::integer <> 4
     or (evaluation ->> 'observedSeriesBuckets')::integer <> 160
     or (evaluation ->> 'coveragePercent')::numeric <> 100
     or (evaluation ->> 'minimumSeriesCoveragePercent')::numeric <> 100
     or jsonb_array_length(evaluation -> 'missingCountries') <> 0
     or jsonb_array_length(evaluation -> 'countriesCovered') <> 5 then
    raise exception 'La evaluación saludable es incorrecta: %.', evaluation;
  end if;

  evaluation := public.evaluate_api_slo(
    clock_timestamp(),
    interval '30 days'
  );
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or (evaluation ->> 'expectedBucketsPerSeries')::integer <> 2880
     or (evaluation ->> 'minimumRequiredBucketsPerSeries')::integer <> 2852
     or jsonb_array_length(evaluation -> 'undercoveredSeries') <> 40
     or (evaluation ->> 'evidenceFresh')::boolean then
    raise exception 'Una hora saludable afirmó cobertura de 30 días: %.',
      evaluation;
  end if;

  perform public.record_api_slo_window(
    'synthetic-ci-breach',
    'PE',
    'south-america-west',
    'client-risks',
    'api_key',
    window_start_value,
    window_end_value,
    10000,
    0,
    0,
    10000,
    0,
    100,
    500,
    700,
    'ci://architecture/slo/breach'
  );
  evaluation := public.evaluate_api_slo(
    clock_timestamp(),
    interval '1 hour'
  );
  if evaluation ->> 'status' <> 'breached'
     or (evaluation ->> 'worstWindowP95Ms')::numeric <> 500
     or (evaluation ->> 'errorBudgetRemaining')::numeric <> 0
     or (evaluation ->> 'burnRate')::numeric <= 1
     or (evaluation ->> 'errorBudgetConsumedPercent')::numeric <= 100 then
    raise exception 'La brecha no consumió el presupuesto: %.', evaluation;
  end if;
end
$$;

reset role;

do $$
declare
  mutation_blocked boolean := false;
  pii_columns integer;
begin
  begin
    update private.api_slo_windows set p95_ms = p95_ms + 1;
  exception when others then
    mutation_blocked := true;
  end;
  if not mutation_blocked then
    raise exception 'Una ventana SLI pudo modificarse.';
  end if;

  select count(*) into pii_columns
  from information_schema.columns
  where table_schema = 'private'
    and table_name = 'api_slo_windows'
    and column_name in (
      'organization_id', 'user_id', 'client_id', 'search_text',
      'api_key', 'contact_email', 'request_body', 'response_body'
    );
  if pii_columns <> 0 then
    raise exception 'La telemetría contiene columnas sensibles.';
  end if;
  if has_schema_privilege('authenticated', 'private', 'USAGE')
     or has_function_privilege(
       'authenticated',
       'public.evaluate_api_slo(timestamp with time zone,interval)',
       'EXECUTE'
     ) then
    raise exception 'El rol authenticated accede a telemetría privada.';
  end if;
end
$$;

insert into private.api_slo_windows (
  source, probe_country_code, deployment_region, resource,
  authentication_type, window_start, window_end, request_count,
  success_count, rejected_count, server_error_count, timeout_count,
  p50_ms, p95_ms, p99_ms, evidence_url, observed_at
)
values (
  'retention-test', 'PE', 'south-america-west', 'portfolio', 'api_key',
  clock_timestamp() - interval '402 days',
  clock_timestamp() - interval '402 days' + interval '5 minutes',
  1, 1, 0, 0, 0, 1, 2, 3, 'ci://architecture/slo/retention',
  clock_timestamp() - interval '402 days'
);

set local role service_role;
do $$
begin
  if public.purge_api_slo_windows(
    clock_timestamp() - interval '400 days'
  ) <> 1 then
    raise exception 'La retención SLI no eliminó exactamente una ventana.';
  end if;
end
$$;

reset role;
do $$
begin
  if exists (
    select 1 from private.api_slo_windows where source = 'retention-test'
  ) then
    raise exception 'La ventana SLI vencida sobrevivió a retención.';
  end if;
end
$$;

rollback;
