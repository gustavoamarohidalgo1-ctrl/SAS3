\set ON_ERROR_STOP on

begin;

insert into auth.users (id) values
  ('36000000-0000-0000-0000-000000000001'),
  ('36000000-0000-0000-0000-000000000002');
insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('36000000-0000-0000-0000-000000000010', 'Mensajería Uno', 'PE',
   '20360000001', 'PEN', 'America/Lima'),
  ('36000000-0000-0000-0000-000000000020', 'Mensajería Dos', 'PE',
   '20360000002', 'PEN', 'America/Lima');
insert into public.profiles (id, organization_id, full_name, role) values
  ('36000000-0000-0000-0000-000000000001',
   '36000000-0000-0000-0000-000000000010', 'Dueña Mensajería', 'owner'),
  ('36000000-0000-0000-0000-000000000002',
   '36000000-0000-0000-0000-000000000020', 'Dueño Mensajería', 'owner');

insert into public.whatsapp_connections (
  organization_id, phone_number_id, display_phone, status
) values (
  '36000000-0000-0000-0000-000000000010',
  'legacy-account-1', '+51 999 111 001', 'active'
);
insert into public.whatsapp_connections (
  organization_id, phone_number_id, display_phone, status,
  provider_key, provider_account_id
) values (
  '36000000-0000-0000-0000-000000000020',
  'legacy-alias-2', '+51 999 111 002', 'active',
  'http-template-v1', 'legacy-account-1'
);

do $$
declare
  defaulted record;
  invalid_provider_blocked boolean := false;
begin
  select provider_key, provider_account_id into defaulted
  from public.whatsapp_connections
  where organization_id = '36000000-0000-0000-0000-000000000010';
  if defaulted.provider_key <> 'meta-whatsapp-v1'
     or defaulted.provider_account_id <> 'legacy-account-1' then
    raise exception 'La conexión heredada no recibió identidad de proveedor.';
  end if;
  begin
    insert into public.whatsapp_connections (
      organization_id, phone_number_id, display_phone, provider_key
    ) values (
      '36000000-0000-0000-0000-000000000010',
      'invalid-account', '+51 999 111 003', 'INVALID PROVIDER'
    );
  exception when check_violation then
    invalid_provider_blocked := true;
  end;
  if not invalid_provider_blocked then
    raise exception 'Se aceptó una identidad de proveedor inválida.';
  end if;
end
$$;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '36000000-0000-0000-0000-000000000001',
  true
);
select set_config('request.jwt.claim.aal', 'aal2', true);
do $$
begin
  if (select count(*) from public.whatsapp_connections) <> 1
     or (
       select provider_key from public.whatsapp_connections limit 1
     ) <> 'meta-whatsapp-v1' then
    raise exception 'RLS mezcló conexiones de proveedores entre empresas.';
  end if;
end
$$;

rollback;
