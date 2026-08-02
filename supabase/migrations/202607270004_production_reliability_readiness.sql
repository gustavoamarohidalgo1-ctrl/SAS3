-- migration-mode: expand
-- description: Evaluación agregada de SLO, recuperación y releases.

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

revoke all on function public.evaluate_production_reliability(timestamptz)
from public, anon, authenticated;
grant execute on function public.evaluate_production_reliability(timestamptz)
to service_role;
