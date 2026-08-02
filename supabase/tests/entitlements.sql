\set ON_ERROR_STOP on

begin;

update public.subscription_plan_entitlements
set entitlement_value = '2'
where plan = 'starter' and entitlement_key = 'invoices_per_month';

insert into auth.users (id) values
  ('33000000-0000-0000-0000-000000000001'),
  ('33000000-0000-0000-0000-000000000002'),
  ('33000000-0000-0000-0000-000000000003');
insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('33000000-0000-0000-0000-000000000010', 'Capacidades Uno', 'PE',
   '20330000001', 'PEN', 'America/Lima');
insert into public.profiles (id, organization_id, full_name, role)
values (
  '33000000-0000-0000-0000-000000000001',
  '33000000-0000-0000-0000-000000000010',
  'Dueña Capacidades', 'owner'
);
insert into public.clients (
  id, organization_id, legal_name, tax_id, phone, whatsapp_opt_in_at,
  credit_limit, credit_currency
) values (
  '33000000-0000-0000-0000-000000000100',
  '33000000-0000-0000-0000-000000000010',
  'Cliente Capacidades', '20330000100', '+51999111000', now(),
  10000, 'PEN'
);

set local role service_role;
select public.apply_subscription_provider_event(
  'billing-test', 'entitlement-event-001',
  '33000000-0000-0000-0000-000000000010', 'starter', 'active',
  'customer-entitlement-001', 'subscription-entitlement-001',
  null, clock_timestamp() + interval '1 month', false
);

reset role;

insert into public.profiles (id, organization_id, full_name, role)
values (
  '33000000-0000-0000-0000-000000000002',
  '33000000-0000-0000-0000-000000000010',
  'Segundo Miembro', 'collector'
);

do $$
declare
  extra_user_blocked boolean := false;
begin
  begin
    insert into public.profiles (id, organization_id, full_name, role)
    values (
      '33000000-0000-0000-0000-000000000003',
      '33000000-0000-0000-0000-000000000010',
      'Miembro Excedente', 'sales'
    );
  exception when others then
    extra_user_blocked := sqlerrm like '%límite de usuarios%';
  end;
  if not extra_user_blocked then
    raise exception 'El límite de usuarios no se aplicó.';
  end if;
end
$$;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '33000000-0000-0000-0000-000000000001',
  true
);
select set_config('request.jwt.claim.aal', 'aal2', true);

select public.create_invoice(
  '33000000-0000-0000-0000-000000000100', 'LIMIT-1',
  current_date, current_date + 30, 'PEN', 100, 'entitlement-invoice-001'
);
select public.create_invoice(
  '33000000-0000-0000-0000-000000000100', 'LIMIT-2',
  current_date, current_date + 30, 'PEN', 100, 'entitlement-invoice-002'
);

do $$
declare
  invoice_blocked boolean := false;
  import_blocked boolean := false;
  api_blocked boolean := false;
  automation_blocked boolean := false;
  own_invoice_id uuid;
begin
  select id into own_invoice_id
  from public.invoices
  where number = 'LIMIT-1';
  begin
    perform public.create_invoice(
      '33000000-0000-0000-0000-000000000100', 'LIMIT-3',
      current_date, current_date + 30, 'PEN', 100,
      'entitlement-invoice-003'
    );
  exception when others then
    invoice_blocked := sqlerrm like '%límite mensual de facturas%';
  end;
  begin
    perform public.import_invoices(
      jsonb_build_array(jsonb_build_object(
        'clientId', '33000000-0000-0000-0000-000000000100',
        'number', 'LIMIT-IMPORT',
        'issuedAt', current_date,
        'dueAt', current_date + 30,
        'amount', 100
      )),
      'PEN',
      'entitlement-import-001'
    );
  exception when others then
    import_blocked := sqlerrm like '%límite mensual de facturas%';
  end;
  begin
    perform public.create_api_client(
      'ERP sin capacidad',
      array['portfolio:read']::public.api_scope[],
      120,
      clock_timestamp() + interval '30 days',
      'production',
      'Contacto del ERP',
      'erp@example.test'
    );
  exception when others then
    api_blocked := sqlerrm like '%no incluye acceso a la API%';
  end;
  begin
    perform public.enqueue_whatsapp_message(
      '33000000-0000-0000-0000-000000000100',
      own_invoice_id,
      'payment_reminder', 'es', 'entitlement-message-001'
    );
  exception when others then
    automation_blocked := sqlerrm like '%no incluye automatización%';
  end;
  if not invoice_blocked or not import_blocked or not api_blocked then
    raise exception
      'Las capacidades no bloquearon todas las fronteras: invoice %, import %, api %.',
      invoice_blocked, import_blocked, api_blocked;
  end if;
  if not automation_blocked then
    raise exception 'La automatización sin capacidad no fue bloqueada.';
  end if;
end
$$;

-- Un mensaje entrante debe poder registrarse incluso si el plan no automatiza
-- salidas, para no perder webhooks ni respuestas del cliente.
reset role;
insert into public.message_events (
  organization_id, client_id, direction, body, status
) values (
  '33000000-0000-0000-0000-000000000010',
  '33000000-0000-0000-0000-000000000100',
  'inbound', 'Confirmo el pago', 'read'
);

rollback;
