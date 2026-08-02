\set ON_ERROR_STOP on

begin;

insert into auth.users (id) values
  ('31000000-0000-0000-0000-000000000001'),
  ('32000000-0000-0000-0000-000000000002'),
  ('31000000-0000-0000-0000-000000000003');

insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('31000000-0000-0000-0000-000000000010', 'API organization one', 'PE',
   '20310000001', 'PEN', 'America/Lima'),
  ('32000000-0000-0000-0000-000000000020', 'API organization two', 'PE',
   '20320000002', 'PEN', 'America/Lima');

insert into public.profiles (id, organization_id, full_name, role) values
  ('31000000-0000-0000-0000-000000000001',
   '31000000-0000-0000-0000-000000000010', 'API owner one', 'owner'),
  ('32000000-0000-0000-0000-000000000002',
   '32000000-0000-0000-0000-000000000020', 'API owner two', 'owner'),
  ('31000000-0000-0000-0000-000000000003',
   '31000000-0000-0000-0000-000000000010', 'API salesperson', 'sales');

insert into public.clients
  (id, organization_id, legal_name, tax_id, credit_limit, credit_currency)
values
  ('31000000-0000-0000-0000-000000000100',
   '31000000-0000-0000-0000-000000000010', 'API client one',
   '20310000111', 5000, 'PEN'),
  ('32000000-0000-0000-0000-000000000200',
   '32000000-0000-0000-0000-000000000020', 'API client two',
   '20320000222', 5000, 'PEN');

insert into public.invoices
  (organization_id, client_id, number, issued_at, due_at, currency,
   original_amount, outstanding_amount)
values
  ('31000000-0000-0000-0000-000000000010',
   '31000000-0000-0000-0000-000000000100',
   'API-ONE', '2026-07-01', '2026-08-01', 'PEN', 1000, 1000),
  ('32000000-0000-0000-0000-000000000020',
   '32000000-0000-0000-0000-000000000200',
   'API-TWO', '2026-07-01', '2026-08-01', 'PEN', 2000, 2000);

create temporary table api_test_state (
  kind text primary key,
  api_client_id uuid not null,
  api_key text not null,
  previous_api_key text
);
grant select, insert, update on api_test_state to authenticated, service_role;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '31000000-0000-0000-0000-000000000001',
  true
);
select set_config('request.jwt.claim.aal', 'aal2', true);

insert into api_test_state (kind, api_client_id, api_key)
select
  'limited',
  (result ->> 'id')::uuid,
  result ->> 'apiKey'
from (
  select public.create_api_client(
    'Limited portfolio reader',
    array['portfolio:read']::public.api_scope[],
    10,
    clock_timestamp() + interval '1 day',
    'production',
    'Limited test owner',
    'limited@example.test'
  ) as result
) created;

insert into api_test_state (kind, api_client_id, api_key)
select
  'sandbox',
  (result ->> 'id')::uuid,
  result ->> 'apiKey'
from (
  select public.create_api_client(
    'Synthetic sandbox integration',
    array[
      'portfolio:read', 'client-risks:read', 'invoices:read', 'clients:read'
    ]::public.api_scope[],
    120,
    clock_timestamp() + interval '30 days',
    'sandbox',
    'Sandbox owner',
    'sandbox@example.test'
  ) as result
) created;

insert into api_test_state (kind, api_client_id, api_key)
select
  'lifecycle',
  (result ->> 'id')::uuid,
  result ->> 'apiKey'
from (
  select public.create_api_client(
    'Lifecycle integration',
    array[
      'portfolio:read', 'client-risks:read', 'invoices:read', 'clients:read'
    ]::public.api_scope[],
    120,
    clock_timestamp() + interval '30 days',
    'production',
    'Lifecycle owner',
    'lifecycle@example.test'
  ) as result
) created;

insert into api_test_state (kind, api_client_id, api_key)
select
  'expired',
  (result ->> 'id')::uuid,
  result ->> 'apiKey'
from (
  select public.create_api_client(
    'Short lived integration',
    array['portfolio:read']::public.api_scope[],
    10,
    clock_timestamp() + interval '1 hour',
    'sandbox',
    'Expiry test owner',
    'expiry@example.test'
  ) as result
) created;

do $$
declare
  visible_clients integer;
  exposed_secret_columns integer;
  raw_key text;
  lifecycle_environment text;
  lifecycle_contact_name text;
  lifecycle_contact_email text;
begin
  select count(*) into visible_clients from public.api_clients;
  if visible_clients <> 4 then
    raise exception 'El propietario no ve sus cuatro credenciales: %.',
      visible_clients;
  end if;
  select count(*) into exposed_secret_columns
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'api_clients'
    and column_name in ('api_key', 'secret', 'secret_hash');
  if exposed_secret_columns <> 0 then
    raise exception 'El catálogo público expone columnas secretas.';
  end if;
  select environment, contact_name, contact_email
  into lifecycle_environment, lifecycle_contact_name, lifecycle_contact_email
  from public.api_clients
  where id = (
    select api_client_id from api_test_state where kind = 'lifecycle'
  );
  if lifecycle_environment <> 'production'
     or lifecycle_contact_name <> 'Lifecycle owner'
     or lifecycle_contact_email <> 'lifecycle@example.test' then
    raise exception 'El inventario operativo no conservó contacto y entorno.';
  end if;
  select api_key into raw_key
  from api_test_state
  where kind = 'lifecycle';
  if raw_key !~ '^cc_live_[0-9a-f]{12}_[0-9a-f]{64}$' then
    raise exception 'La clave generada no tiene el formato esperado.';
  end if;
end
$$;

select set_config(
  'request.jwt.claim.sub',
  '31000000-0000-0000-0000-000000000003',
  true
);
do $$
declare
  creation_blocked boolean := false;
begin
  begin
    perform public.create_api_client(
      'Unauthorized salesperson',
      array['portfolio:read']::public.api_scope[],
      10,
      clock_timestamp() + interval '1 day',
      'sandbox',
      'Unauthorized owner',
      'unauthorized@example.test'
    );
  exception when others then
    creation_blocked := true;
  end;
  if not creation_blocked then
    raise exception 'Un miembro sales creó una credencial.';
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
  visible_clients integer;
  foreign_id uuid;
  cross_tenant_revoke_blocked boolean := false;
begin
  select count(*) into visible_clients from public.api_clients;
  if visible_clients <> 0 then
    raise exception 'RLS expuso credenciales de otra organización.';
  end if;
  select api_client_id into foreign_id
  from api_test_state
  where kind = 'lifecycle';
  begin
    perform public.revoke_api_client(foreign_id);
  exception when others then
    cross_tenant_revoke_blocked := true;
  end;
  if not cross_tenant_revoke_blocked then
    raise exception 'Una organización revocó la credencial de otra.';
  end if;
end
$$;

reset role;
update public.api_clients
set created_at = clock_timestamp() - interval '2 days',
    expires_at = clock_timestamp() - interval '1 day'
where id = (select api_client_id from api_test_state where kind = 'expired');
set local role service_role;

do $$
declare
  lifecycle_key text;
  limited_key text;
  expired_key text;
  sandbox_key text;
  sandbox_id uuid;
  result jsonb;
  request_number integer;
begin
  select api_key into lifecycle_key
  from api_test_state where kind = 'lifecycle';
  select api_key into limited_key
  from api_test_state where kind = 'limited';
  select api_key into expired_key
  from api_test_state where kind = 'expired';
  select api_key, api_client_id into sandbox_key, sandbox_id
  from api_test_state where kind = 'sandbox';

  result := public.authorize_read_api_request(
    encode(digest(sandbox_key, 'sha256'), 'hex'),
    'portfolio'
  );
  if result ->> 'status' <> 'ok'
     or result ->> 'apiEnvironment' <> 'sandbox'
     or result ->> 'currency' <> 'PEN' then
    raise exception 'La autorización sandbox perdió su contexto: %.', result;
  end if;
  result := public.execute_authorized_read_api_request(
    sandbox_id,
    'portfolio',
    '{}'::jsonb
  );
  if result ->> 'status' <> 'sandbox'
     or result ? 'data'
     or result::text like '%API client%' then
    raise exception 'Una clave sandbox alcanzó datos autoritativos: %.', result;
  end if;

  result := public.execute_read_api_request(
    encode(digest(expired_key, 'sha256'), 'hex'),
    'portfolio',
    '{}'::jsonb
  );
  if result ->> 'status' <> 'unauthorized' then
    raise exception 'Una credencial vencida siguió activa: %.', result;
  end if;

  result := public.execute_read_api_request(
    encode(digest(lifecycle_key, 'sha256'), 'hex'),
    'invoices',
    '{"search_text":"","status_filter":"all","page_size":50}'::jsonb
  );
  if result ->> 'status' <> 'ok'
     or jsonb_array_length(result -> 'data' -> 'items') <> 1
     or result -> 'data' -> 'items' -> 0 -> 'client' ->> 'name'
       <> 'API client one' then
    raise exception 'La API key no preservó el tenant: %.', result;
  end if;
  if result::text like '%API client two%' then
    raise exception 'La respuesta contiene datos de otra organización: %.', result;
  end if;

  result := public.execute_read_api_request(
    encode(digest(limited_key, 'sha256'), 'hex'),
    'clients',
    '{"page_size":24}'::jsonb
  );
  if result ->> 'status' <> 'forbidden' then
    raise exception 'Una clave sin scope accedió a clientes: %.', result;
  end if;

  for request_number in 1..10 loop
    result := public.execute_read_api_request(
      encode(digest(limited_key, 'sha256'), 'hex'),
      'portfolio',
      '{}'::jsonb
    );
    if result ->> 'status' <> 'ok' then
      raise exception 'La cuota rechazó antes del límite en %: %.',
        request_number, result;
    end if;
  end loop;
  result := public.execute_read_api_request(
    encode(digest(limited_key, 'sha256'), 'hex'),
    'portfolio',
    '{}'::jsonb
  );
  if result ->> 'status' <> 'rate_limited'
     or (result -> 'rateLimit' ->> 'remaining')::integer <> 0 then
    raise exception 'La cuota no rechazó la solicitud once: %.', result;
  end if;
end
$$;

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '31000000-0000-0000-0000-000000000001',
  true
);

update api_test_state state
set previous_api_key = state.api_key,
    api_key = rotated.result ->> 'apiKey'
from (
  select public.rotate_api_client(
    (select api_client_id from api_test_state where kind = 'lifecycle')
  ) as result
) rotated
where state.kind = 'lifecycle';

reset role;
set local role service_role;
do $$
declare
  old_key text;
  new_key text;
  result jsonb;
begin
  select previous_api_key, api_key into old_key, new_key
  from api_test_state where kind = 'lifecycle';
  result := public.execute_read_api_request(
    encode(digest(old_key, 'sha256'), 'hex'), 'portfolio', '{}'::jsonb
  );
  if result ->> 'status' <> 'unauthorized' then
    raise exception 'La rotación dejó activa la clave anterior: %.', result;
  end if;
  result := public.execute_read_api_request(
    encode(digest(new_key, 'sha256'), 'hex'), 'portfolio', '{}'::jsonb
  );
  if result ->> 'status' <> 'ok' then
    raise exception 'La clave rotada no funciona: %.', result;
  end if;
end
$$;

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '31000000-0000-0000-0000-000000000001',
  true
);
select public.revoke_api_client(
  (select api_client_id from api_test_state where kind = 'lifecycle')
);

reset role;
set local role service_role;
do $$
declare
  revoked_key text;
  result jsonb;
begin
  select api_key into revoked_key
  from api_test_state where kind = 'lifecycle';
  result := public.execute_read_api_request(
    encode(digest(revoked_key, 'sha256'), 'hex'), 'portfolio', '{}'::jsonb
  );
  if result ->> 'status' <> 'unauthorized' then
    raise exception 'La revocación no invalidó la clave: %.', result;
  end if;
end
$$;

reset role;
do $$
declare
  lifecycle_key text;
  leaked_events integer;
  leaked_contact_events integer;
  lifecycle_id uuid;
  active_bucket_count integer;
begin
  if has_schema_privilege('authenticated', 'private', 'USAGE') then
    raise exception 'El rol authenticated tiene acceso al esquema privado.';
  end if;
  select api_key, api_client_id into lifecycle_key, lifecycle_id
  from api_test_state where kind = 'lifecycle';
  select count(*) into leaked_events
  from (
    select metadata::text as payload
    from public.audit_events
    where entity_id = lifecycle_id
    union all
    select payload::text
    from public.outbox_events
    where aggregate_id = lifecycle_id
  ) events
  where payload like '%' || lifecycle_key || '%';
  if leaked_events <> 0 then
    raise exception 'Una bitácora expuso la clave en texto plano.';
  end if;
  select count(*) into leaked_contact_events
  from (
    select metadata::text as payload
    from public.audit_events
    where entity_id = lifecycle_id
    union all
    select payload::text
    from public.outbox_events
    where aggregate_id = lifecycle_id
  ) events
  where payload like '%lifecycle@example.test%';
  if leaked_contact_events <> 0 then
    raise exception 'Una bitácora expuso el correo operativo.';
  end if;
  select sum(request_count) into active_bucket_count
  from private.api_request_buckets
  where api_client_id = (
    select api_client_id from api_test_state where kind = 'limited'
  );
  if active_bucket_count <> 10 then
    raise exception 'El contador atómico terminó en %, se esperaba 10.',
      active_bucket_count;
  end if;
end
$$;

update private.api_request_buckets
set bucket_start = date_trunc('minute', clock_timestamp() - interval '3 days');
set local role service_role;
do $$
begin
  if public.purge_api_request_buckets(clock_timestamp() - interval '2 days') < 1
  then
    raise exception 'La retención no eliminó el bucket vencido.';
  end if;
end
$$;
reset role;
do $$
begin
  if exists (select 1 from private.api_request_buckets) then
    raise exception 'La retención dejó buckets vencidos.';
  end if;
end
$$;

rollback;
