\set ON_ERROR_STOP on

\if :{?benchmark_iterations}
\else
  \set benchmark_iterations 50
\endif
\if :{?p95_threshold_ms}
\else
  \set p95_threshold_ms 300
\endif

set role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '90000000-0000-0000-0000-000000000001',
  false
);
select set_config(
  'cobraclaro.benchmark_iterations',
  :'benchmark_iterations',
  false
);
select set_config(
  'cobraclaro.p95_threshold_ms',
  :'p95_threshold_ms',
  false
);

create temporary table benchmark_samples (
  scenario text not null,
  elapsed_ms double precision not null
);

do $$
declare
  first_page jsonb;
  second_page jsonb;
  page_cursor jsonb;
  first_client_page jsonb;
  second_client_page jsonb;
  client_cursor jsonb;
begin
  first_page := public.search_invoice_page('', 'all', null, null, 50);
  page_cursor := first_page->'nextCursor';
  if jsonb_array_length(first_page->'items') <> 50
    or not (first_page->>'hasMore')::boolean
    or page_cursor is null
  then
    raise exception 'The first keyset page is incomplete: %', first_page;
  end if;

  second_page := public.search_invoice_page(
    '',
    'all',
    (page_cursor->>'dueAt')::date,
    (page_cursor->>'id')::uuid,
    50
  );
  if exists (
    select 1
    from jsonb_array_elements(first_page->'items') first_item
    join jsonb_array_elements(second_page->'items') second_item
      on first_item->>'id' = second_item->>'id'
  ) then
    raise exception 'Keyset pagination returned duplicate invoices.';
  end if;

  first_client_page := public.search_client_page('', null, null, 10);
  client_cursor := first_client_page->'nextCursor';
  if jsonb_array_length(first_client_page->'items') <> 10
    or not (first_client_page->>'hasMore')::boolean
    or client_cursor is null
  then
    raise exception 'The first client page is incomplete: %',
      first_client_page;
  end if;
  second_client_page := public.search_client_page(
    '',
    client_cursor->>'nameKey',
    (client_cursor->>'id')::uuid,
    10
  );
  if exists (
    select 1
    from jsonb_array_elements(first_client_page->'items') first_item
    join jsonb_array_elements(second_client_page->'items') second_item
      on first_item->'client'->>'id' = second_item->'client'->>'id'
  ) then
    raise exception 'Keyset pagination returned duplicate clients.';
  end if;
end
$$;

do $$
declare
  started_at timestamptz;
  iteration integer;
begin
  for iteration in 1..current_setting(
    'cobraclaro.benchmark_iterations'
  )::integer loop
    started_at := clock_timestamp();
    perform public.portfolio_summary();
    insert into benchmark_samples values (
      'portfolio_summary',
      extract(epoch from clock_timestamp() - started_at) * 1000
    );

    started_at := clock_timestamp();
    perform id
    from public.invoices
    where deleted_at is null
      and status in ('pending', 'promised')
    order by due_at, id
    limit 500;
    insert into benchmark_samples values (
      'open_invoice_window',
      extract(epoch from clock_timestamp() - started_at) * 1000
    );

    started_at := clock_timestamp();
    perform id
    from public.payments
    order by paid_at desc
    limit 200;
    insert into benchmark_samples values (
      'recent_payments',
      extract(epoch from clock_timestamp() - started_at) * 1000
    );

    started_at := clock_timestamp();
    perform public.search_invoice_page('', 'all', null, null, 50);
    insert into benchmark_samples values (
      'invoice_page',
      extract(epoch from clock_timestamp() - started_at) * 1000
    );

    started_at := clock_timestamp();
    perform public.search_invoice_page(
      'Scale client 17',
      'all',
      null,
      null,
      50
    );
    insert into benchmark_samples values (
      'invoice_text_search',
      extract(epoch from clock_timestamp() - started_at) * 1000
    );

    started_at := clock_timestamp();
    perform public.search_client_page('', null, null, 24);
    insert into benchmark_samples values (
      'client_directory_page',
      extract(epoch from clock_timestamp() - started_at) * 1000
    );

    started_at := clock_timestamp();
    perform public.search_client_page('Scale client 17', null, null, 24);
    insert into benchmark_samples values (
      'client_directory_search',
      extract(epoch from clock_timestamp() - started_at) * 1000
    );

    started_at := clock_timestamp();
    perform public.client_risk_summary();
    insert into benchmark_samples values (
      'client_risk_summary',
      extract(epoch from clock_timestamp() - started_at) * 1000
    );

    started_at := clock_timestamp();
    perform public.workspace_operational_health();
    insert into benchmark_samples values (
      'financial_operational_health',
      extract(epoch from clock_timestamp() - started_at) * 1000
    );

    started_at := clock_timestamp();
    perform public.financial_slo_snapshot();
    insert into benchmark_samples values (
      'financial_slo_snapshot',
      extract(epoch from clock_timestamp() - started_at) * 1000
    );

    started_at := clock_timestamp();
    perform public.financial_operations_console();
    insert into benchmark_samples values (
      'financial_operations_console',
      extract(epoch from clock_timestamp() - started_at) * 1000
    );
  end loop;
end
$$;

create temporary table benchmark_results as
select
  scenario,
  count(*)::integer as samples,
  round(avg(elapsed_ms)::numeric, 3) as average_ms,
  round(
    percentile_cont(0.95) within group (order by elapsed_ms)::numeric,
    3
  ) as p95_ms,
  round(max(elapsed_ms)::numeric, 3) as maximum_ms
from benchmark_samples
group by scenario;

table benchmark_results;

do $$
declare
  failed_scenarios text;
begin
  select string_agg(scenario || '=' || p95_ms || 'ms', ', ')
  into failed_scenarios
  from benchmark_results
  where p95_ms > current_setting('cobraclaro.p95_threshold_ms')::numeric;

  if failed_scenarios is not null then
    raise exception 'Performance p95 gate failed (threshold % ms): %',
      current_setting('cobraclaro.p95_threshold_ms'), failed_scenarios;
  end if;
end
$$;

reset role;
