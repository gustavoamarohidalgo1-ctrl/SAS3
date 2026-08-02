\set ON_ERROR_STOP on

begin;

insert into auth.users (id) values
  ('37000000-0000-0000-0000-000000000001'),
  ('37000000-0000-0000-0000-000000000002');
insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values (
  '37000000-0000-0000-0000-000000000010',
  'Organización MFA', 'PE', '20370000001', 'PEN', 'America/Lima'
);
insert into public.profiles (id, organization_id, full_name, role) values
  ('37000000-0000-0000-0000-000000000001',
   '37000000-0000-0000-0000-000000000010', 'Dueña MFA', 'owner'),
  ('37000000-0000-0000-0000-000000000002',
   '37000000-0000-0000-0000-000000000010', 'Cobrador MFA', 'collector');
insert into public.clients
  (id, organization_id, legal_name, tax_id, credit_limit, credit_currency)
values (
  '37000000-0000-0000-0000-000000000100',
  '37000000-0000-0000-0000-000000000010',
  'Cliente MFA', '20370000111', 10000, 'PEN'
);

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '37000000-0000-0000-0000-000000000001',
  true
);

do $$
declare
  missing_aal_blocked boolean := false;
  aal1_blocked boolean := false;
  direct_update_blocked boolean := false;
begin
  begin
    perform public.create_invoice(
      '37000000-0000-0000-0000-000000000100', 'MFA-BLOCKED-1',
      current_date, current_date + 30, 'PEN', 100, 'mfa-blocked-001'
    );
  exception when insufficient_privilege then
    missing_aal_blocked := sqlerrm like '%requiere MFA%';
  end;
  if not missing_aal_blocked then
    raise exception 'Un administrador mutó datos sin nivel AAL.';
  end if;

  perform set_config('request.jwt.claim.aal', 'aal1', true);
  begin
    perform public.create_invoice(
      '37000000-0000-0000-0000-000000000100', 'MFA-BLOCKED-2',
      current_date, current_date + 30, 'PEN', 100, 'mfa-blocked-002'
    );
  exception when insufficient_privilege then
    aal1_blocked := sqlerrm like '%requiere MFA%';
  end;
  if not aal1_blocked then
    raise exception 'Un administrador mutó datos con AAL1.';
  end if;

  begin
    update public.clients
    set legal_name = 'Cambio no autorizado'
    where id = '37000000-0000-0000-0000-000000000100';
  exception when insufficient_privilege then
    direct_update_blocked := true;
  end;
  if not direct_update_blocked then
    raise exception 'La escritura directa omitió la protección MFA.';
  end if;
end
$$;

select set_config('request.jwt.claim.aal', 'aal2', true);
select public.create_invoice(
  '37000000-0000-0000-0000-000000000100', 'MFA-ADMIN',
  current_date, current_date + 30, 'PEN', 100, 'mfa-admin-001'
);

select set_config(
  'request.jwt.claim.sub',
  '37000000-0000-0000-0000-000000000002',
  true
);
select set_config('request.jwt.claim.aal', 'aal1', true);
select public.create_invoice(
  '37000000-0000-0000-0000-000000000100', 'MFA-COLLECTOR',
  current_date, current_date + 30, 'PEN', 100, 'mfa-collector-001'
);

reset role;
do $$
begin
  if (
    select count(*) from public.invoices
    where organization_id = '37000000-0000-0000-0000-000000000010'
  ) <> 2 then
    raise exception 'Las operaciones bloqueadas dejaron efectos parciales.';
  end if;
  if (
    select count(*) from public.outbox_events
    where organization_id = '37000000-0000-0000-0000-000000000010'
      and event_type = 'invoice.created'
  ) <> 2 then
    raise exception 'El outbox no coincide con las mutaciones autorizadas.';
  end if;
end
$$;

rollback;
