\set ON_ERROR_STOP on

begin;

insert into auth.users (id) values
  ('35000000-0000-0000-0000-000000000001'),
  ('35000000-0000-0000-0000-000000000002');

insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('35000000-0000-0000-0000-000000000010',
   'Organización Activación A', 'PE', '20350000001', 'PEN', 'America/Lima'),
  ('35000000-0000-0000-0000-000000000020',
   'Organización Activación B', 'PE', '20350000002', 'PEN', 'America/Lima');

insert into public.profiles (id, organization_id, full_name, role) values
  ('35000000-0000-0000-0000-000000000001',
   '35000000-0000-0000-0000-000000000010', 'Administradora A', 'admin'),
  ('35000000-0000-0000-0000-000000000002',
   '35000000-0000-0000-0000-000000000020', 'Administradora B', 'admin');

-- Grants: la escritura es exclusiva de service_role y la lectura es
-- autenticada vía RLS.
do $$
begin
  if has_function_privilege(
    'anon', 'public.record_activation_event(uuid, text, text)', 'execute'
  ) then
    raise exception 'anon puede registrar eventos de activación.';
  end if;
  if has_function_privilege(
    'authenticated',
    'public.record_activation_event(uuid, text, text)',
    'execute'
  ) then
    raise exception 'authenticated puede registrar eventos directamente.';
  end if;
  if not has_function_privilege(
    'service_role',
    'public.record_activation_event(uuid, text, text)',
    'execute'
  ) then
    raise exception 'service_role no puede registrar eventos.';
  end if;
  if has_table_privilege(
    'authenticated', 'public.activation_events_daily', 'insert'
  ) then
    raise exception 'authenticated puede escribir el embudo directamente.';
  end if;
  if not has_table_privilege(
    'authenticated', 'public.activation_events_daily', 'select'
  ) then
    raise exception 'authenticated no puede leer su embudo.';
  end if;
end
$$;

-- Upsert atómico: acumula por día y evento sin duplicar filas.
do $$
declare
  recorded integer;
  rows_a integer;
begin
  perform public.record_activation_event(
    '35000000-0000-0000-0000-000000000010', 'payment.registered', 'portfolio'
  );
  perform public.record_activation_event(
    '35000000-0000-0000-0000-000000000010', 'payment.registered', 'portfolio'
  );
  perform public.record_activation_event(
    '35000000-0000-0000-0000-000000000010', 'client.created', 'clients'
  );
  perform public.record_activation_event(
    '35000000-0000-0000-0000-000000000020', 'client.created', 'clients'
  );

  select event_count into recorded
  from public.activation_events_daily
  where organization_id = '35000000-0000-0000-0000-000000000010'
    and day = current_date
    and event_name = 'payment.registered';
  if recorded <> 2 then
    raise exception 'El upsert no acumuló el conteo del día: %.', recorded;
  end if;

  select count(*) into rows_a
  from public.activation_events_daily
  where organization_id = '35000000-0000-0000-0000-000000000010';
  if rows_a <> 2 then
    raise exception 'El upsert duplicó filas del día: %.', rows_a;
  end if;
end
$$;

-- Idempotencia por día: una fila histórica no se altera al registrar hoy.
insert into public.activation_events_daily (
  organization_id, day, event_name, capability, event_count
) values (
  '35000000-0000-0000-0000-000000000010',
  current_date - 1,
  'payment.registered',
  'portfolio',
  5
);

do $$
declare
  historical integer;
  today_count integer;
begin
  perform public.record_activation_event(
    '35000000-0000-0000-0000-000000000010', 'payment.registered', 'portfolio'
  );
  select event_count into historical
  from public.activation_events_daily
  where organization_id = '35000000-0000-0000-0000-000000000010'
    and day = current_date - 1
    and event_name = 'payment.registered';
  if historical <> 5 then
    raise exception 'El registro de hoy alteró la fila histórica: %.',
      historical;
  end if;
  select event_count into today_count
  from public.activation_events_daily
  where organization_id = '35000000-0000-0000-0000-000000000010'
    and day = current_date
    and event_name = 'payment.registered';
  if today_count <> 3 then
    raise exception 'El conteo del día no avanzó a 3: %.', today_count;
  end if;
end
$$;

-- Validaciones del RPC: allowlist de eventos y organización existente.
do $$
declare
  rejected_event boolean := false;
  rejected_org boolean := false;
begin
  begin
    perform public.record_activation_event(
      '35000000-0000-0000-0000-000000000010', 'invoice.cancelled', 'portfolio'
    );
  exception when invalid_parameter_value then
    rejected_event := true;
  end;
  if not rejected_event then
    raise exception 'El RPC aceptó un evento fuera de la allowlist.';
  end if;

  begin
    perform public.record_activation_event(
      '35000000-0000-0000-0000-000000009999', 'client.created', 'clients'
    );
  exception when invalid_parameter_value then
    rejected_org := true;
  end;
  if not rejected_org then
    raise exception 'El RPC aceptó una organización inexistente.';
  end if;
end
$$;

-- RLS: un miembro solo ve su organización y no puede escribir directamente.
set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '35000000-0000-0000-0000-000000000001',
  true
);

do $$
declare
  visible integer;
  foreign_rows integer;
  rejected boolean := false;
begin
  select count(*) into visible from public.activation_events_daily;
  if visible <> 3 then
    raise exception 'El miembro no ve exactamente sus 3 filas: %.', visible;
  end if;
  select count(*) into foreign_rows
  from public.activation_events_daily
  where organization_id = '35000000-0000-0000-0000-000000000020';
  if foreign_rows <> 0 then
    raise exception 'RLS expuso el embudo de otra organización.';
  end if;

  begin
    insert into public.activation_events_daily (
      organization_id, day, event_name, capability, event_count
    ) values (
      '35000000-0000-0000-0000-000000000010',
      current_date,
      'client.created',
      'clients',
      1
    );
  exception when insufficient_privilege then
    rejected := true;
  end;
  if not rejected then
    raise exception 'authenticated insertó directamente en el embudo.';
  end if;
end
$$;

reset role;

rollback;
