-- Test de equivalencia semántica de cartera (lado base de datos).
--
-- Fuente de verdad: shared/fixtures/portfolio-equivalence.fixture.json
-- (agregados calculados a mano, importes en unidades menores, today fijo
-- 2026-07-15). Este archivo es una COPIA embebida de ese fixture: cualquier
-- cambio en el fixture debe reflejarse aquí y viceversa. El espejo en el
-- motor de dominio es src/domain/portfolio-equivalence.test.ts.
--
-- Diferencia de enfoque respecto al test local: los RPCs fijan "hoy" con
-- (now() at time zone organizations.timezone)::date, que no es inyectable,
-- así que las fechas se insertan relativas a CURRENT_DATE conservando los
-- mismos desfases del fixture (cada literal lleva su fecha ISO entre
-- comentarios). Todos los márgenes del fixture son de al menos 5 días, por
-- lo que un desfase de ±1 día entre CURRENT_DATE del servidor y la fecha en
-- America/Lima no altera ningún agregado. Excepción documentada:
-- recoveredThisMonth se reafirma sobre los pagos literales del fixture
-- porque la ventana "mes en curso" se mueve con la fecha de ejecución.
--
-- Se verifican los campos comunes a todas las versiones del RPC
-- (202607270001, 202607280001, schema.sql y 202607280004). Los campos
-- añadidos por 202607280004 (promiseKeptRate, collectionEffectiveness,
-- baselineCollectionDays, attributableRecovered) no tienen equivalente en
-- el store local y no se verifican aquí.

\set ON_ERROR_STOP on

begin;

insert into auth.users (id)
values ('40000000-0000-0000-0000-000000000001');

insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('40000000-0000-0000-0000-000000000010',
   'Organización Equivalencia', 'PE', '20444444444', 'PEN', 'America/Lima');

insert into public.profiles (id, organization_id, full_name, role)
values
  ('40000000-0000-0000-0000-000000000001',
   '40000000-0000-0000-0000-000000000010',
   'Cobrador Equivalencia', 'admin');

-- Clientes del fixture (límites en unidades mayores: minor / 100).
insert into public.clients
  (id, organization_id, legal_name, tax_id, credit_limit, credit_currency)
values
  ('40000000-0000-0000-0000-000000000101',
   '40000000-0000-0000-0000-000000000010',
   'Alimentos del Sur', '20111111111', 5000.00, 'PEN'),
  ('40000000-0000-0000-0000-000000000102',
   '40000000-0000-0000-0000-000000000010',
   'Bodega Luna', '20222222222', 4000.00, 'PEN'),
  ('40000000-0000-0000-0000-000000000103',
   '40000000-0000-0000-0000-000000000010',
   'Distribuidora Andina', '20333333333', 2000.00, 'PEN'),
  ('40000000-0000-0000-0000-000000000104',
   '40000000-0000-0000-0000-000000000010',
   'Panadería Sol', '20444444441', 1000.00, 'PEN'),
  ('40000000-0000-0000-0000-000000000105',
   '40000000-0000-0000-0000-000000000010',
   'Mercado Central', '20555555555', 1000.00, 'PEN');

-- Facturas del fixture. Desfases calculados desde today = 2026-07-15.
insert into public.invoices
  (id, organization_id, client_id, number, issued_at, due_at, currency,
   original_amount, outstanding_amount, status)
values
  -- fac-1: emitida 2026-05-10, vence 2026-06-09 (vencida 36 días)
  ('40000000-0000-0000-0000-000000001001',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000000101',
   'F001-1', current_date - 66, current_date - 36, 'PEN',
   3000.00, 3000.00, 'pending'),
  -- fac-2: emitida 2026-04-01, vence 2026-05-01 (pagada a los 19 días)
  ('40000000-0000-0000-0000-000000001002',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000000101',
   'F001-2', current_date - 105, current_date - 75, 'PEN',
   2000.00, 0.00, 'paid'),
  -- fac-3: emitida 2026-06-01, vence 2026-07-10 (vencida 5 días, prometida)
  ('40000000-0000-0000-0000-000000001003',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000000102',
   'F001-3', current_date - 44, current_date - 5, 'PEN',
   1500.00, 1500.00, 'promised'),
  -- fac-4: emitida 2026-06-15, vence 2026-07-05 (parcial, vencida 10 días)
  ('40000000-0000-0000-0000-000000001004',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000000103',
   'F001-4', current_date - 30, current_date - 10, 'PEN',
   1200.00, 450.00, 'pending'),
  -- fac-5: emitida 2026-07-01, vence 2026-07-30 (vigente)
  ('40000000-0000-0000-0000-000000001005',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000000104',
   'F001-5', current_date - 14, current_date + 15, 'PEN',
   500.00, 500.00, 'pending'),
  -- fac-6: emitida 2026-07-05, vence 2026-08-04 (vigente, 85% de la línea)
  ('40000000-0000-0000-0000-000000001006',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000000105',
   'F001-6', current_date - 10, current_date + 20, 'PEN',
   850.00, 850.00, 'pending'),
  -- fac-7: emitida 2026-05-02, vence 2026-06-01 (dos pagos, último 26 días)
  ('40000000-0000-0000-0000-000000001007',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000000105',
   'F001-7', current_date - 74, current_date - 44, 'PEN',
   600.00, 0.00, 'paid'),
  -- fac-8: emitida 2026-06-10, vence 2026-07-10 (anulada: no cuenta)
  ('40000000-0000-0000-0000-000000001008',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000000105',
   'F001-8', current_date - 35, current_date - 5, 'PEN',
   400.00, 400.00, 'cancelled'),
  -- fac-9: emitida 2026-06-05, vence 2026-07-05 (pagada a los 39 días)
  ('40000000-0000-0000-0000-000000001009',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000000105',
   'F001-9', current_date - 40, current_date - 10, 'PEN',
   700.00, 0.00, 'paid'),
  -- fac-10: emitida 2026-06-01, vence 2026-07-01 (pagada a los 24 días)
  ('40000000-0000-0000-0000-000000001010',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000000101',
   'F001-10', current_date - 44, current_date - 14, 'PEN',
   900.00, 0.00, 'paid');

-- Pagos del fixture (mediodía para estabilidad de fecha entre zonas).
insert into public.payments
  (id, organization_id, invoice_id, currency, amount, paid_at, method)
values
  -- pag-1: 2026-04-20
  ('40000000-0000-0000-0000-000000002001',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000001002',
   'PEN', 2000.00, (current_date - 86)::timestamp + interval '12 hours',
   'transfer'),
  -- pag-2: 2026-07-01 (parcial sobre fac-4, sigue abierta)
  ('40000000-0000-0000-0000-000000002002',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000001004',
   'PEN', 750.00, (current_date - 14)::timestamp + interval '12 hours',
   'yape'),
  -- pag-3: 2026-05-20
  ('40000000-0000-0000-0000-000000002003',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000001007',
   'PEN', 300.00, (current_date - 56)::timestamp + interval '12 hours',
   'transfer'),
  -- pag-4: 2026-05-28
  ('40000000-0000-0000-0000-000000002004',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000001007',
   'PEN', 300.00, (current_date - 48)::timestamp + interval '12 hours',
   'plin'),
  -- pag-5: 2026-07-14
  ('40000000-0000-0000-0000-000000002005',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000001009',
   'PEN', 700.00, (current_date - 1)::timestamp + interval '12 hours',
   'cash'),
  -- pag-6: 2026-06-25
  ('40000000-0000-0000-0000-000000002006',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000001010',
   'PEN', 900.00, (current_date - 20)::timestamp + interval '12 hours',
   'transfer');

-- pro-1: promesa activa (kept IS NULL) sobre fac-3, prometida 2026-07-20.
insert into public.payment_promises
  (id, organization_id, invoice_id, promised_for, promised_amount, currency)
values
  ('40000000-0000-0000-0000-000000003001',
   '40000000-0000-0000-0000-000000000010',
   '40000000-0000-0000-0000-000000001003',
   current_date + 5, 1500.00, 'PEN');

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '40000000-0000-0000-0000-000000000001',
  true
);
select set_config('request.jwt.claim.aal', 'aal2', true);

do $$
declare
  summary jsonb;
  risks jsonb;
  expected_month numeric(18, 4);
begin
  summary := public.portfolio_summary();

  if summary->>'currency' <> 'PEN' then
    raise exception 'portfolio_summary.currency: esperado PEN, recibido %',
      summary->>'currency';
  end if;
  if (summary->>'openInvoiceCount')::integer <> 5 then
    raise exception
      'portfolio_summary.openInvoiceCount: esperado 5, recibido %',
      summary->>'openInvoiceCount';
  end if;
  -- 630000 unidades menores = 6300.00
  if (summary->>'portfolio')::numeric <> 6300.00 then
    raise exception 'portfolio_summary.portfolio: esperado 6300.00, recibido %',
      summary->>'portfolio';
  end if;
  if (summary->>'overdueInvoiceCount')::integer <> 3 then
    raise exception
      'portfolio_summary.overdueInvoiceCount: esperado 3, recibido %',
      summary->>'overdueInvoiceCount';
  end if;
  -- 495000 unidades menores = 4950.00
  if (summary->>'overdueAmount')::numeric <> 4950.00 then
    raise exception
      'portfolio_summary.overdueAmount: esperado 4950.00, recibido %',
      summary->>'overdueAmount';
  end if;
  if (summary->>'recovered')::numeric <> 4950.00 then
    raise exception
      'portfolio_summary.recovered: esperado 4950.00, recibido %',
      summary->>'recovered';
  end if;
  if (summary->>'activePromiseCount')::integer <> 1 then
    raise exception
      'portfolio_summary.activePromiseCount: esperado 1, recibido %',
      summary->>'activePromiseCount';
  end if;
  -- 150000 unidades menores = 1500.00
  if (summary->>'activePromiseAmount')::numeric <> 1500.00 then
    raise exception
      'portfolio_summary.activePromiseAmount: esperado 1500.00, recibido %',
      summary->>'activePromiseAmount';
  end if;
  if (summary->>'averageCollectionDays')::integer <> 27 then
    raise exception
      'portfolio_summary.averageCollectionDays: esperado 27, recibido %',
      summary->>'averageCollectionDays';
  end if;

  -- La ventana "mes en curso" se mueve con CURRENT_DATE: se reafirma sobre
  -- los pagos literales del fixture en lugar de un literal fijo (1450.00
  -- solo es válido cuando "hoy" cae en julio de 2026, como en el test local).
  select coalesce(sum(pago.amount), 0)
  into expected_month
  from (values
    (2000.00::numeric, current_date - 86),
    (750.00, current_date - 14),
    (300.00, current_date - 56),
    (300.00, current_date - 48),
    (700.00, current_date - 1),
    (900.00, current_date - 20)
  ) as pago(amount, paid_on)
  where pago.paid_on >= date_trunc('month', current_date)::date
    and pago.paid_on
      < (date_trunc('month', current_date) + interval '1 month')::date;
  if (summary->>'recoveredThisMonth')::numeric <> expected_month then
    raise exception
      'portfolio_summary.recoveredThisMonth: esperado %, recibido %',
      expected_month, summary->>'recoveredThisMonth';
  end if;

  risks := public.client_risk_summary();

  if (risks->>'totalClients')::integer <> 5 then
    raise exception 'client_risk_summary.totalClients: esperado 5, recibido %',
      risks->>'totalClients';
  end if;
  if (risks->>'healthyClients')::integer <> 1 then
    raise exception
      'client_risk_summary.healthyClients: esperado 1, recibido %',
      risks->>'healthyClients';
  end if;
  if (risks->>'watchClients')::integer <> 3 then
    raise exception 'client_risk_summary.watchClients: esperado 3, recibido %',
      risks->>'watchClients';
  end if;
  if (risks->>'criticalClients')::integer <> 1 then
    raise exception
      'client_risk_summary.criticalClients: esperado 1, recibido %',
      risks->>'criticalClients';
  end if;
end
$$;

rollback;
