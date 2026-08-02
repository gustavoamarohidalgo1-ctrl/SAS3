\set ON_ERROR_STOP on

begin;

set local role service_role;

do $$
declare
  evaluation jsonb;
begin
  evaluation := public.evaluate_production_reliability(clock_timestamp());
  if evaluation ->> 'status' <> 'insufficient_evidence'
     or (evaluation ->> 'productionReady')::boolean
     or jsonb_array_length(evaluation -> 'blockingChecks') <> 9
     or evaluation -> 'checks' -> 'slo30Days' ->> 'status'
       <> 'insufficient_evidence'
     or evaluation -> 'checks' -> 'disasterRecovery' ->> 'status'
       <> 'insufficient_evidence'
     or evaluation -> 'checks' -> 'weeklyRelease' ->> 'status'
       <> 'insufficient_evidence'
     or evaluation -> 'checks' -> 'infrastructureTopology' ->> 'status'
       <> 'insufficient_evidence'
     or evaluation -> 'checks' -> 'providerCredentials' ->> 'status'
       <> 'insufficient_evidence'
     or evaluation -> 'checks' -> 'regionalPlacement' ->> 'status'
       <> 'insufficient_evidence'
     or evaluation -> 'checks' -> 'tenantIsolation' ->> 'status'
       <> 'insufficient_evidence' then
    raise exception 'Producción sin evidencia afirmó preparación: %.',
      evaluation;
  end if;
end
$$;

reset role;

do $$
begin
  if to_regprocedure(
    'public.evaluate_production_reliability(timestamp with time zone)'
  ) is null then
    raise exception 'Falta el evaluador agregado de producción.';
  end if;
  if has_function_privilege(
    'authenticated',
    'public.evaluate_production_reliability(timestamp with time zone)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.evaluate_production_reliability(timestamp with time zone)',
    'EXECUTE'
  ) then
    raise exception 'Los permisos del evaluador de producción son incorrectos.';
  end if;
end
$$;

rollback;
