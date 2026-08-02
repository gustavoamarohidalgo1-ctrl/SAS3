\set ON_ERROR_STOP on

begin;

insert into auth.users (id) values
  ('34000000-0000-0000-0000-000000000001'),
  ('34000000-0000-0000-0000-000000000002');

do $$
begin
  if has_schema_privilege('authenticated', 'private', 'usage') then
    raise exception 'authenticated puede inspeccionar el esquema privado.';
  end if;
  if has_table_privilege(
    'authenticated',
    'private.client_telemetry_rate_limits',
    'select'
  ) then
    raise exception 'authenticated puede leer las ventanas privadas.';
  end if;
  if has_function_privilege(
    'anon',
    'public.consume_client_telemetry_quota()',
    'execute'
  ) then
    raise exception 'anon puede consumir la cuota autenticada.';
  end if;
  if not has_function_privilege(
    'authenticated',
    'public.consume_client_telemetry_quota()',
    'execute'
  ) then
    raise exception 'authenticated no puede consumir su cuota.';
  end if;
end
$$;

set local role authenticated;

do $$
declare
  rejected boolean := false;
begin
  begin
    perform public.consume_client_telemetry_quota();
  exception when invalid_authorization_specification then
    rejected := true;
  end;
  if not rejected then
    raise exception 'Una llamada sin JWT consumió cuota.';
  end if;
end
$$;

select set_config(
  'request.jwt.claim.sub',
  '34000000-0000-0000-0000-000000000001',
  true
);

do $$
declare
  decision jsonb;
  attempt integer;
begin
  for attempt in 1..20 loop
    decision := public.consume_client_telemetry_quota();
    if not (decision ->> 'allowed')::boolean then
      raise exception 'La cuota rechazó prematuramente el intento %.', attempt;
    end if;
    if (decision ->> 'remaining')::integer <> 20 - attempt then
      raise exception 'Remaining incorrecto en el intento %: %.',
        attempt, decision;
    end if;
  end loop;

  decision := public.consume_client_telemetry_quota();
  if (decision ->> 'allowed')::boolean
     or (decision ->> 'remaining')::integer <> 0
     or (decision ->> 'limit')::integer <> 20
     or (decision ->> 'resetAt')::timestamptz <= clock_timestamp() then
    raise exception 'La decisión distribuida 429 es inválida: %.', decision;
  end if;

  decision := public.consume_client_telemetry_quota();
  if (decision ->> 'allowed')::boolean then
    raise exception 'El contador saturado volvió a aceptar eventos.';
  end if;
end
$$;

select set_config(
  'request.jwt.claim.sub',
  '34000000-0000-0000-0000-000000000002',
  true
);

do $$
declare
  decision jsonb := public.consume_client_telemetry_quota();
begin
  if not (decision ->> 'allowed')::boolean
     or (decision ->> 'remaining')::integer <> 19 then
    raise exception 'La cuota mezcló dos identidades: %.', decision;
  end if;
end
$$;

reset role;

do $$
declare
  row_count integer;
begin
  select count(*) into row_count
  from private.client_telemetry_rate_limits;
  if row_count <> 2 then
    raise exception 'La tabla no conserva exactamente una fila por actor: %.',
      row_count;
  end if;

  update private.client_telemetry_rate_limits
  set window_started_at =
        date_trunc('minute', clock_timestamp() - interval '2 minutes'),
      request_count = 20
  where actor_id = '34000000-0000-0000-0000-000000000001';
end
$$;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '34000000-0000-0000-0000-000000000001',
  true
);

do $$
declare
  decision jsonb := public.consume_client_telemetry_quota();
begin
  if not (decision ->> 'allowed')::boolean
     or (decision ->> 'remaining')::integer <> 19 then
    raise exception 'Una ventana vencida no reinició la cuota: %.', decision;
  end if;
end
$$;

rollback;
