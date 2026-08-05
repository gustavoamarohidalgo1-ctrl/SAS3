\set ON_ERROR_STOP on

begin;

insert into auth.users (id)
values ('51000000-0000-0000-0000-000000000001');

insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('51000000-0000-0000-0000-000000000010',
   'Organización Lotes', 'PE', '20510000001', 'PEN', 'America/Lima');

insert into public.profiles (id, organization_id, full_name, role)
values
  ('51000000-0000-0000-0000-000000000001',
   '51000000-0000-0000-0000-000000000010', 'Owner Lotes', 'owner');

insert into public.clients
  (id, organization_id, legal_name, tax_id, credit_limit, credit_currency)
values
  ('51000000-0000-0000-0000-000000000100',
   '51000000-0000-0000-0000-000000000010',
   'Cliente Lotes', '20510000002', 10000, 'PEN');

insert into public.invoices
  (id, organization_id, client_id, number, issued_at, due_at, currency,
   original_amount, outstanding_amount)
values
  ('51000000-0000-0000-0000-000000001001',
   '51000000-0000-0000-0000-000000000010',
   '51000000-0000-0000-0000-000000000100',
   'LOTE-1', current_date, current_date + 30, 'PEN', 100, 100),
  ('51000000-0000-0000-0000-000000001002',
   '51000000-0000-0000-0000-000000000010',
   '51000000-0000-0000-0000-000000000100',
   'LOTE-2', current_date, current_date + 30, 'PEN', 200, 200),
  ('51000000-0000-0000-0000-000000001003',
   '51000000-0000-0000-0000-000000000010',
   '51000000-0000-0000-0000-000000000100',
   'ROLLBACK-1', current_date, current_date + 30, 'PEN', 300, 300);

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '51000000-0000-0000-0000-000000000001',
  true
);

do $$
declare
  first_response jsonb;
  repeated_response jsonb;
  atomic_failure boolean := false;
begin
  first_response := public.register_bulk_payment(
    jsonb_build_array(
      jsonb_build_object(
        'invoiceId', '51000000-0000-0000-0000-000000001001',
        'amount', 100,
        'currency', 'PEN'
      ),
      jsonb_build_object(
        'invoiceId', '51000000-0000-0000-0000-000000001002',
        'amount', 200,
        'currency', 'PEN'
      )
    ),
    'transfer',
    'LOTE-CONECTADO',
    'bulk-payment-command-001'
  );
  repeated_response := public.register_bulk_payment(
    jsonb_build_array(
      jsonb_build_object(
        'invoiceId', '51000000-0000-0000-0000-000000001001',
        'amount', 100,
        'currency', 'PEN'
      ),
      jsonb_build_object(
        'invoiceId', '51000000-0000-0000-0000-000000001002',
        'amount', 200,
        'currency', 'PEN'
      )
    ),
    'transfer',
    'LOTE-CONECTADO',
    'bulk-payment-command-001'
  );
  if first_response <> repeated_response or first_response->>'count' <> '2' then
    raise exception 'El lote no conservó una respuesta idempotente.';
  end if;
  if (select count(*) from public.payments
      where reference = 'LOTE-CONECTADO') <> 2 then
    raise exception 'El lote idempotente creó una cantidad incorrecta de pagos.';
  end if;

  begin
    perform public.register_bulk_payment(
      jsonb_build_array(
        jsonb_build_object(
          'invoiceId', '51000000-0000-0000-0000-000000001003',
          'amount', 300,
          'currency', 'PEN'
        ),
        jsonb_build_object(
          'invoiceId', '51000000-0000-0000-0000-000000009999',
          'amount', 50,
          'currency', 'PEN'
        )
      ),
      'cash',
      'LOTE-ROLLBACK',
      'bulk-payment-command-rollback'
    );
  exception when others then
    atomic_failure := true;
  end;
  if not atomic_failure then
    raise exception 'El lote inválido fue aceptado.';
  end if;
  if exists (select 1 from public.payments where reference = 'LOTE-ROLLBACK')
     or (select outstanding_amount from public.invoices
         where id = '51000000-0000-0000-0000-000000001003') <> 300 then
    raise exception 'El lote inválido dejó una escritura parcial.';
  end if;
end
$$;

rollback;
