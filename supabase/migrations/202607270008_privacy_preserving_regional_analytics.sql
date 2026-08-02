-- migration-mode: expand
-- description: Analítica regional mensual con cohortes y supresión.

create table private.regional_analytics_runs (
  id uuid primary key default gen_random_uuid(),
  month_start date not null check (month_start = date_trunc('month', month_start)),
  policy_version text not null
    check (policy_version ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  candidate_cohort_count integer not null check (candidate_cohort_count >= 0),
  published_cohort_count integer not null check (published_cohort_count >= 0),
  suppressed_cohort_count integer not null check (suppressed_cohort_count >= 0),
  source_digest text not null check (source_digest ~ '^[0-9a-f]{64}$'),
  generated_at timestamptz not null default clock_timestamp(),
  unique (month_start, policy_version),
  check (
    candidate_cohort_count =
    published_cohort_count + suppressed_cohort_count
  )
);

create table private.regional_portfolio_metrics_monthly (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null
    references private.regional_analytics_runs(id) on delete cascade,
  month_start date not null check (month_start = date_trunc('month', month_start)),
  country_code text not null references public.country_packs(country_code),
  currency text not null
    check (public.currency_fraction_digits(currency) is not null),
  organization_count_bucket integer not null
    check (
      organization_count_bucket >= 20
      and organization_count_bucket % 5 = 0
    ),
  invoice_count_bucket bigint not null
    check (invoice_count_bucket >= 0 and invoice_count_bucket % 100 = 0),
  overdue_invoice_count_bucket bigint not null
    check (
      overdue_invoice_count_bucket >= 0
      and overdue_invoice_count_bucket % 100 = 0
      and overdue_invoice_count_bucket <= invoice_count_bucket
    ),
  original_amount_bucket numeric(22, 4) not null
    check (original_amount_bucket >= 0),
  outstanding_amount_bucket numeric(22, 4) not null
    check (
      outstanding_amount_bucket >= 0
      and outstanding_amount_bucket <= original_amount_bucket
    ),
  max_organization_share_bucket_bps integer not null
    check (
      max_organization_share_bucket_bps between 0 and 2000
      and max_organization_share_bucket_bps % 100 = 0
    ),
  published_at timestamptz not null default clock_timestamp(),
  unique (month_start, country_code, currency),
  foreign key (country_code, currency)
    references public.country_packs(country_code, default_currency),
  check (
    mod(
      original_amount_bucket,
      case when currency = 'CLP' then 1000000 else 10000 end
    ) = 0
  ),
  check (
    mod(
      outstanding_amount_bucket,
      case when currency = 'CLP' then 1000000 else 10000 end
    ) = 0
  )
);

create index regional_portfolio_metrics_monthly_period_idx
on private.regional_portfolio_metrics_monthly
  (month_start desc, country_code, currency);

create or replace function private.protect_regional_analytics()
returns trigger
language plpgsql
set search_path = private
as $$
begin
  if tg_op = 'DELETE'
     and current_setting('cobraclaro.analytics_retention', true) = 'enabled'
     then
    return old;
  end if;
  raise exception 'La analítica regional publicada es inmutable.';
end;
$$;

create trigger regional_analytics_runs_are_immutable
before update or delete on private.regional_analytics_runs
for each row execute function private.protect_regional_analytics();

create trigger regional_portfolio_metrics_are_immutable
before update or delete on private.regional_portfolio_metrics_monthly
for each row execute function private.protect_regional_analytics();

create or replace function public.refresh_regional_portfolio_analytics(
  requested_month date
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  policy_version_constant constant text := 'regional-k20-v1';
  minimum_organizations constant integer := 20;
  maximum_organization_share_bps constant integer := 2000;
  normalized_month date := date_trunc('month', requested_month)::date;
  next_month date := (date_trunc('month', requested_month) + interval '1 month')::date;
  run_id uuid;
  candidate_count integer;
  published_count integer;
  source_digest text;
begin
  if requested_month is null or requested_month <> normalized_month then
    raise exception 'El mes analítico debe ser su primer día.';
  end if;
  if next_month + 7 > current_date then
    raise exception 'El mes requiere siete días de cierre antes de publicarse.';
  end if;
  if normalized_month < date '2020-01-01' then
    raise exception 'El mes analítico está fuera del rango soportado.';
  end if;

  with organization_totals as (
    select
      organizations.country_code,
      invoices.currency,
      organizations.id as organization_id,
      count(*)::bigint as invoice_count,
      count(*) filter (
        where invoices.due_at < next_month
          and invoices.outstanding_amount > 0
      )::bigint as overdue_invoice_count,
      sum(invoices.original_amount)::numeric as original_amount,
      sum(invoices.outstanding_amount)::numeric as outstanding_amount
    from public.invoices
    join public.organizations
      on organizations.id = invoices.organization_id
    where invoices.issued_at >= normalized_month
      and invoices.issued_at < next_month
      and invoices.status <> 'cancelled'
    group by organizations.country_code, invoices.currency, organizations.id
  ),
  cohorts as (
    select
      country_code,
      currency,
      count(*)::integer as organization_count,
      sum(invoice_count)::bigint as invoice_count,
      sum(overdue_invoice_count)::bigint as overdue_invoice_count,
      sum(original_amount)::numeric as original_amount,
      sum(outstanding_amount)::numeric as outstanding_amount,
      coalesce(
        floor(
          max(original_amount) /
          nullif(sum(original_amount), 0) * 10000
        )::integer,
        0
      ) as max_organization_share_bps
    from organization_totals
    group by country_code, currency
  )
  select
    count(*)::integer,
    count(*) filter (
      where organization_count >= minimum_organizations
        and max_organization_share_bps <= maximum_organization_share_bps
    )::integer,
    encode(
      digest(
        coalesce(
          jsonb_agg(
            jsonb_build_object(
              'countryCode', country_code,
              'currency', currency,
              'organizationCount', organization_count,
              'invoiceCount', invoice_count,
              'overdueInvoiceCount', overdue_invoice_count,
              'originalAmount', original_amount,
              'outstandingAmount', outstanding_amount,
              'maxOrganizationShareBps', max_organization_share_bps
            )
            order by country_code, currency
          )::text,
          '[]'
        ),
        'sha256'
      ),
      'hex'
    )
  into candidate_count, published_count, source_digest
  from cohorts;

  insert into private.regional_analytics_runs (
    month_start, policy_version, candidate_cohort_count,
    published_cohort_count, suppressed_cohort_count, source_digest
  )
  values (
    normalized_month, policy_version_constant, candidate_count,
    published_count, candidate_count - published_count, source_digest
  )
  on conflict (month_start, policy_version) do nothing
  returning id into run_id;

  if run_id is null then
    select id into strict run_id
    from private.regional_analytics_runs
    where month_start = normalized_month
      and policy_version = policy_version_constant;
    return jsonb_build_object(
      'runId', run_id,
      'monthStart', normalized_month,
      'policyVersion', policy_version_constant,
      'duplicate', true
    );
  end if;

  with organization_totals as (
    select
      organizations.country_code,
      invoices.currency,
      organizations.id as organization_id,
      count(*)::bigint as invoice_count,
      count(*) filter (
        where invoices.due_at < next_month
          and invoices.outstanding_amount > 0
      )::bigint as overdue_invoice_count,
      sum(invoices.original_amount)::numeric as original_amount,
      sum(invoices.outstanding_amount)::numeric as outstanding_amount
    from public.invoices
    join public.organizations
      on organizations.id = invoices.organization_id
    where invoices.issued_at >= normalized_month
      and invoices.issued_at < next_month
      and invoices.status <> 'cancelled'
    group by organizations.country_code, invoices.currency, organizations.id
  ),
  cohorts as (
    select
      country_code,
      currency,
      count(*)::integer as organization_count,
      sum(invoice_count)::bigint as invoice_count,
      sum(overdue_invoice_count)::bigint as overdue_invoice_count,
      sum(original_amount)::numeric as original_amount,
      sum(outstanding_amount)::numeric as outstanding_amount,
      floor(
        max(original_amount) /
        nullif(sum(original_amount), 0) * 10000
      )::integer as max_organization_share_bps
    from organization_totals
    group by country_code, currency
  )
  insert into private.regional_portfolio_metrics_monthly (
    run_id, month_start, country_code, currency,
    organization_count_bucket, invoice_count_bucket,
    overdue_invoice_count_bucket, original_amount_bucket,
    outstanding_amount_bucket, max_organization_share_bucket_bps
  )
  select
    run_id,
    normalized_month,
    country_code,
    currency,
    floor(organization_count::numeric / 5)::integer * 5,
    floor(invoice_count::numeric / 100)::bigint * 100,
    floor(overdue_invoice_count::numeric / 100)::bigint * 100,
    floor(
      original_amount /
      case when currency = 'CLP' then 1000000 else 10000 end
    ) * case when currency = 'CLP' then 1000000 else 10000 end,
    floor(
      outstanding_amount /
      case when currency = 'CLP' then 1000000 else 10000 end
    ) * case when currency = 'CLP' then 1000000 else 10000 end,
    floor(max_organization_share_bps::numeric / 100)::integer * 100
  from cohorts
  where organization_count >= minimum_organizations
    and max_organization_share_bps <= maximum_organization_share_bps;

  return jsonb_build_object(
    'runId', run_id,
    'monthStart', normalized_month,
    'policyVersion', policy_version_constant,
    'candidateCohortCount', candidate_count,
    'publishedCohortCount', published_count,
    'suppressedCohortCount', candidate_count - published_count,
    'duplicate', false
  );
end;
$$;

create or replace function public.regional_portfolio_analytics(
  from_month date,
  through_month date
)
returns table (
  month_start date,
  country_code text,
  currency text,
  organization_count_bucket integer,
  invoice_count_bucket bigint,
  overdue_invoice_count_bucket bigint,
  original_amount_bucket numeric,
  outstanding_amount_bucket numeric,
  collection_rate_bucket_bps integer,
  max_organization_share_bucket_bps integer,
  policy_version text
)
language plpgsql
stable
security definer
set search_path = public, private
as $$
begin
  if from_month is null or through_month is null
     or from_month <> date_trunc('month', from_month)::date
     or through_month <> date_trunc('month', through_month)::date
     or from_month > through_month
     or through_month > (date_trunc('month', current_date) - interval '1 month')::date
     or through_month > from_month + interval '60 months' then
    raise exception 'El rango analítico mensual es inválido.';
  end if;
  return query
  select
    metrics.month_start,
    metrics.country_code,
    metrics.currency,
    metrics.organization_count_bucket,
    metrics.invoice_count_bucket,
    metrics.overdue_invoice_count_bucket,
    metrics.original_amount_bucket,
    metrics.outstanding_amount_bucket,
    case
      when metrics.original_amount_bucket = 0 then 0
      else floor(
        (
          metrics.original_amount_bucket - metrics.outstanding_amount_bucket
        ) / metrics.original_amount_bucket * 100
      )::integer * 100
    end,
    metrics.max_organization_share_bucket_bps,
    runs.policy_version
  from private.regional_portfolio_metrics_monthly metrics
  join private.regional_analytics_runs runs on runs.id = metrics.run_id
  where metrics.month_start between from_month and through_month
  order by metrics.month_start, metrics.country_code, metrics.currency;
end;
$$;

create or replace function public.purge_regional_analytics(
  before_month date default (
    date_trunc('month', current_date) - interval '7 years'
  )::date
)
returns integer
language plpgsql
security definer
set search_path = private
as $$
declare
  deleted_rows integer;
begin
  if before_month <> date_trunc('month', before_month)::date then
    raise exception 'El límite de retención debe ser el inicio de un mes.';
  end if;
  perform set_config('cobraclaro.analytics_retention', 'enabled', true);
  delete from private.regional_analytics_runs
  where month_start < before_month;
  get diagnostics deleted_rows = row_count;
  perform set_config('cobraclaro.analytics_retention', 'disabled', true);
  return deleted_rows;
end;
$$;

revoke all on function public.refresh_regional_portfolio_analytics(date)
from public, anon, authenticated;
grant execute on function public.refresh_regional_portfolio_analytics(date)
to service_role;
revoke all on function public.regional_portfolio_analytics(date, date)
from public, anon, authenticated;
grant execute on function public.regional_portfolio_analytics(date, date)
to service_role;
revoke all on function public.purge_regional_analytics(date)
from public, anon, authenticated;
grant execute on function public.purge_regional_analytics(date)
to service_role;
