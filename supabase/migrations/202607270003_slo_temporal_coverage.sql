-- migration-mode: expand
-- description: Exige cobertura temporal real por serie en el SLO regional.

create or replace function public.evaluate_api_slo(
  as_of timestamptz default clock_timestamp(),
  lookback interval default interval '30 days'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  target_countries text[] := array['PE', 'CO', 'EC', 'CL', 'MX'];
  target_resources text[] := array[
    'portfolio', 'client-risks', 'invoices', 'clients'
  ];
  target_authentications text[] := array['jwt', 'api_key'];
  covered_countries text[];
  missing_countries text[];
  missing_series jsonb;
  stale_series jsonb;
  undercovered_series jsonb;
  missing_series_count integer;
  stale_series_count integer;
  undercovered_series_count integer;
  expected_buckets_per_series integer;
  minimum_required_buckets integer;
  observed_series_buckets bigint;
  coverage_percent numeric;
  minimum_series_coverage_percent numeric;
  total_requests bigint;
  successful_requests bigint;
  rejected_requests bigint;
  bad_requests bigint;
  worst_p95 numeric;
  latest_window_end timestamptz;
  availability_percent numeric;
  rejection_percent numeric;
  error_budget_allowed numeric;
  error_budget_remaining numeric;
  error_budget_consumed_percent numeric;
  burn_rate numeric;
  evidence_fresh boolean;
  evaluation_status text;
begin
  if lookback < interval '1 hour' or lookback > interval '31 days' then
    raise exception 'La ventana de evaluación debe estar entre 1 hora y 31 días.';
  end if;

  select
    coalesce(sum(request_count), 0),
    coalesce(sum(success_count), 0),
    coalesce(sum(rejected_count), 0),
    coalesce(sum(server_error_count + timeout_count), 0),
    coalesce(max(p95_ms), 0),
    max(window_end),
    coalesce(array_agg(distinct probe_country_code), '{}'::text[])
  into
    total_requests, successful_requests, rejected_requests, bad_requests,
    worst_p95, latest_window_end, covered_countries
  from private.api_slo_windows
  where window_end > as_of - lookback
    and window_end <= as_of;

  select coalesce(array_agg(country_code order by country_code), '{}'::text[])
  into missing_countries
  from unnest(target_countries) country_code
  where not country_code = any(covered_countries);

  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'countryCode', requirement.country_code,
          'resource', requirement.resource_name,
          'authenticationType', requirement.authentication_type
        )
        order by requirement.country_code, requirement.resource_name,
          requirement.authentication_type
      ),
      '[]'::jsonb
    ),
    count(*)
  into missing_series, missing_series_count
  from (
    select
      countries.country_code,
      resources.resource_name,
      authentications.authentication_type
    from unnest(target_countries) as countries(country_code)
    cross join unnest(target_resources) as resources(resource_name)
    cross join unnest(target_authentications)
      as authentications(authentication_type)
    where not exists (
      select 1
      from private.api_slo_windows metric
      where metric.probe_country_code = countries.country_code
        and metric.resource = resources.resource_name
        and metric.authentication_type = authentications.authentication_type
        and metric.window_end > as_of - lookback
        and metric.window_end <= as_of
    )
  ) requirement;

  expected_buckets_per_series :=
    ceil(extract(epoch from lookback) / 900)::integer;
  minimum_required_buckets :=
    ceil(expected_buckets_per_series * 0.99)::integer;

  with series_coverage as (
    select
      countries.country_code,
      resources.resource_name,
      authentications.authentication_type,
      count(distinct date_bin(
        interval '15 minutes',
        metric.window_end,
        timestamptz '2000-01-01 00:00:00+00'
      )) as observed_buckets
    from unnest(target_countries) as countries(country_code)
    cross join unnest(target_resources) as resources(resource_name)
    cross join unnest(target_authentications)
      as authentications(authentication_type)
    left join private.api_slo_windows metric
      on metric.probe_country_code = countries.country_code
     and metric.resource = resources.resource_name
     and metric.authentication_type = authentications.authentication_type
     and metric.window_end > as_of - lookback
     and metric.window_end <= as_of
    group by
      countries.country_code,
      resources.resource_name,
      authentications.authentication_type
  )
  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'countryCode', coverage.country_code,
          'resource', coverage.resource_name,
          'authenticationType', coverage.authentication_type,
          'observedBuckets', coverage.observed_buckets,
          'requiredBuckets', minimum_required_buckets,
          'coveragePercent', round(
            100 * coverage.observed_buckets::numeric
              / expected_buckets_per_series,
            2
          )
        )
        order by coverage.country_code, coverage.resource_name,
          coverage.authentication_type
      ) filter (
        where coverage.observed_buckets < minimum_required_buckets
      ),
      '[]'::jsonb
    ),
    count(*) filter (
      where coverage.observed_buckets < minimum_required_buckets
    ),
    coalesce(sum(coverage.observed_buckets), 0),
    coalesce(min(round(
      100 * coverage.observed_buckets::numeric
        / expected_buckets_per_series,
      2
    )), 0)
  into
    undercovered_series, undercovered_series_count,
    observed_series_buckets, minimum_series_coverage_percent
  from series_coverage coverage;

  coverage_percent := round(
    100 * observed_series_buckets::numeric
      / (
        expected_buckets_per_series
        * cardinality(target_countries)
        * cardinality(target_resources)
        * cardinality(target_authentications)
      ),
    2
  );

  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'countryCode', requirement.country_code,
          'resource', requirement.resource_name,
          'authenticationType', requirement.authentication_type
        )
        order by requirement.country_code, requirement.resource_name,
          requirement.authentication_type
      ),
      '[]'::jsonb
    ),
    count(*)
  into stale_series, stale_series_count
  from (
    select
      countries.country_code,
      resources.resource_name,
      authentications.authentication_type
    from unnest(target_countries) as countries(country_code)
    cross join unnest(target_resources) as resources(resource_name)
    cross join unnest(target_authentications)
      as authentications(authentication_type)
    where exists (
      select 1
      from private.api_slo_windows metric
      where metric.probe_country_code = countries.country_code
        and metric.resource = resources.resource_name
        and metric.authentication_type = authentications.authentication_type
        and metric.window_end > as_of - lookback
        and metric.window_end <= as_of
    )
    and not exists (
      select 1
      from private.api_slo_windows metric
      where metric.probe_country_code = countries.country_code
        and metric.resource = resources.resource_name
        and metric.authentication_type = authentications.authentication_type
        and metric.window_end > as_of - interval '2 hours'
        and metric.window_end <= as_of
    )
  ) requirement;

  availability_percent := case
    when total_requests = 0 then null
    else round(
      100 * (total_requests - bad_requests)::numeric / total_requests,
      5
    )
  end;
  rejection_percent := case
    when total_requests = 0 then null
    else round(100 * rejected_requests::numeric / total_requests, 5)
  end;
  error_budget_allowed := total_requests::numeric * 0.0005;
  error_budget_remaining := greatest(
    0,
    error_budget_allowed - bad_requests
  );
  error_budget_consumed_percent := case
    when error_budget_allowed = 0 then null
    else round(100 * bad_requests::numeric / error_budget_allowed, 2)
  end;
  burn_rate := case
    when error_budget_allowed = 0 then null
    else round(bad_requests::numeric / error_budget_allowed, 2)
  end;
  evidence_fresh :=
    missing_series_count = 0
    and stale_series_count = 0
    and undercovered_series_count = 0;
  evaluation_status := case
    when total_requests = 0
      or cardinality(missing_countries) > 0
      or missing_series_count > 0
      or stale_series_count > 0
      or undercovered_series_count > 0
      or not evidence_fresh
      then 'insufficient_evidence'
    when availability_percent < 99.95 or worst_p95 > 300
      then 'breached'
    else 'healthy'
  end;

  return jsonb_build_object(
    'status', evaluation_status,
    'windowStart', as_of - lookback,
    'windowEnd', as_of,
    'requestCount', total_requests,
    'successfulCount', successful_requests,
    'rejectedCount', rejected_requests,
    'badCount', bad_requests,
    'availabilityPercent', availability_percent,
    'availabilityTargetPercent', 99.95,
    'rejectionPercent', rejection_percent,
    'worstWindowP95Ms', worst_p95,
    'latencyTargetP95Ms', 300,
    'errorBudgetAllowed', error_budget_allowed,
    'errorBudgetRemaining', error_budget_remaining,
    'errorBudgetConsumedPercent', error_budget_consumed_percent,
    'burnRate', burn_rate,
    'countriesCovered', to_jsonb(covered_countries),
    'missingCountries', to_jsonb(missing_countries),
    'requiredSeriesCount',
      cardinality(target_countries)
      * cardinality(target_resources)
      * cardinality(target_authentications),
    'missingSeries', missing_series,
    'staleSeries', stale_series,
    'undercoveredSeries', undercovered_series,
    'expectedBucketsPerSeries', expected_buckets_per_series,
    'minimumRequiredBucketsPerSeries', minimum_required_buckets,
    'observedSeriesBuckets', observed_series_buckets,
    'coveragePercent', coverage_percent,
    'minimumSeriesCoveragePercent', minimum_series_coverage_percent,
    'requiredCoveragePercent', 99,
    'latestWindowEnd', latest_window_end,
    'evidenceFresh', evidence_fresh
  );
end;
$$;
