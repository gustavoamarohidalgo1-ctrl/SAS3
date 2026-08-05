\set ON_ERROR_STOP on

create or replace function pg_temp.record_financial_plan(selected_name text,
  selected_query text, selected_organization uuid, maximum_ms numeric)
returns void language plpgsql as $$
declare plan jsonb; execution_ms numeric; sequential_scan boolean; examined bigint;
begin
  execute 'explain (analyze, buffers, format json) '||selected_query into plan;
  execution_ms:=coalesce((plan->0->>'Execution Time')::numeric,0);
  select coalesce(bool_or(value#>>'{}'='Seq Scan'),false) into sequential_scan
  from jsonb_path_query(plan,'strict $.**."Node Type"') value;
  select coalesce(max((value#>>'{}')::numeric)::bigint,0) into examined
  from jsonb_path_query(plan,'strict $.**."Actual Rows"') value;
  if execution_ms>maximum_ms then
    raise exception 'Plan % excedió el máximo: % ms.',selected_name,execution_ms; end if;
  insert into public.financial_query_plan_evidence
    (organization_id,query_name,plan_sha256,execution_ms,rows_examined,sequential_scan)
  values (selected_organization,selected_name,encode(digest(plan::text,'sha256'),'hex'),
    execution_ms,examined,sequential_scan);
end $$;

select pg_temp.record_financial_plan('settlement-review-queue',format(
  'select id from public.payment_settlements where organization_id=%L and status in (''imported'',''review'') order by settled_at desc limit 20',
  '90000000-0000-0000-0000-000000000010'::uuid),
  '90000000-0000-0000-0000-000000000010',100);
select pg_temp.record_financial_plan('financial-incident-queue',format(
  'select id from public.financial_incidents where organization_id=%L and status=''open'' order by severity,detected_at desc limit 20',
  '90000000-0000-0000-0000-000000000010'::uuid),
  '90000000-0000-0000-0000-000000000010',100);

do $$ begin
  if (select count(*) from public.financial_query_plan_evidence where
      organization_id='90000000-0000-0000-0000-000000000010'
      and query_name in ('settlement-review-queue','financial-incident-queue'))<>2 then
    raise exception 'No se registró la evidencia de planes financieros.'; end if;
end $$;
