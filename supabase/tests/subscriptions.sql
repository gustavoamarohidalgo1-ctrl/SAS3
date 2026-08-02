\set ON_ERROR_STOP on

begin;

insert into auth.users (id) values
  ('31000000-0000-0000-0000-000000000001'),
  ('32000000-0000-0000-0000-000000000002');

insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('31000000-0000-0000-0000-000000000010', 'Suscripción Uno', 'PE',
   '20310000001', 'PEN', 'America/Lima'),
  ('32000000-0000-0000-0000-000000000020', 'Suscripción Dos', 'CL',
   '76320000002', 'CLP', 'America/Santiago');

insert into public.profiles (id, organization_id, full_name, role) values
  ('31000000-0000-0000-0000-000000000001',
   '31000000-0000-0000-0000-000000000010', 'Dueña Uno', 'owner'),
  ('32000000-0000-0000-0000-000000000002',
   '32000000-0000-0000-0000-000000000020', 'Dueño Dos', 'owner');

set local role service_role;

do $$
declare
  first_response jsonb;
  repeated_response jsonb;
  conflicting_event_blocked boolean := false;
begin
  first_response := public.apply_subscription_provider_event(
    'billing-test', 'evt-001',
    '31000000-0000-0000-0000-000000000010', 'growth', 'active',
    'customer-private-001', 'subscription-private-001',
    null, '2026-08-27T00:00:00Z', false
  );
  repeated_response := public.apply_subscription_provider_event(
    'billing-test', 'evt-001',
    '31000000-0000-0000-0000-000000000010', 'growth', 'active',
    'customer-private-001', 'subscription-private-001',
    null, '2026-08-27T00:00:00Z', false
  );
  if (first_response->>'duplicate')::boolean
     or not (repeated_response->>'duplicate')::boolean then
    raise exception 'La idempotencia del proveedor es incorrecta.';
  end if;
  begin
    perform public.apply_subscription_provider_event(
      'billing-test', 'evt-001',
      '31000000-0000-0000-0000-000000000010', 'pro', 'active',
      'customer-private-001', 'subscription-private-001',
      null, '2026-08-27T00:00:00Z', false
    );
  exception when others then
    conflicting_event_blocked := true;
  end;
  if not conflicting_event_blocked then
    raise exception 'Un evento repetido aceptó contenido diferente.';
  end if;
end
$$;

reset role;
do $$
begin
  if (
    select count(*) from public.outbox_events
    where event_type = 'subscription.changed'
      and organization_id = '31000000-0000-0000-0000-000000000010'
  ) <> 1 then
    raise exception 'La transición emitió un número incorrecto de eventos.';
  end if;
  if (
    select count(*) from private.subscription_provider_references
    where provider_customer_id = 'customer-private-001'
  ) <> 1 then
    raise exception 'La referencia privada del proveedor no fue persistida.';
  end if;
end
$$;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '31000000-0000-0000-0000-000000000001',
  true
);

do $$
declare
  current_plan jsonb := public.current_subscription();
  direct_table_blocked boolean := false;
begin
  if current_plan->>'plan' <> 'growth'
     or current_plan->>'planName' <> 'Crecimiento'
     or current_plan->>'status' <> 'active'
     or (current_plan->>'monthlyPriceMinor')::bigint <> 24900
     or (current_plan->'entitlements'->>'invoices_per_month')::integer <> 500
     or current_plan::text like '%customer-private%'
     or current_plan::text like '%subscription-private%' then
    raise exception 'La proyección segura de suscripción es incorrecta: %.',
      current_plan;
  end if;
  begin
    perform count(*) from public.subscriptions;
  exception when insufficient_privilege then
    direct_table_blocked := true;
  end;
  if not direct_table_blocked then
    raise exception 'La tabla comercial sigue expuesta directamente.';
  end if;
end
$$;

select set_config(
  'request.jwt.claim.sub',
  '32000000-0000-0000-0000-000000000002',
  true
);

do $$
declare
  current_plan jsonb := public.current_subscription();
begin
  if current_plan->>'plan' <> 'trial'
     or current_plan->>'currency' <> 'CLP'
     or (current_plan->>'currencyFractionDigits')::integer <> 0
     or (current_plan->>'monthlyPriceMinor')::bigint <> 0 then
    raise exception 'La organización sin alta no recibió el plan de prueba: %.',
      current_plan;
  end if;
end
$$;

rollback;
