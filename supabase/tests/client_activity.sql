\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
  ('51000000-0000-0000-0000-000000000001'),
  ('51000000-0000-0000-0000-000000000002'),
  ('51000000-0000-0000-0000-000000000003');

insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('51000000-0000-0000-0000-000000000010',
   'Organización Historial A', 'PE', '20510000001', 'PEN', 'America/Lima'),
  ('51000000-0000-0000-0000-000000000020',
   'Organización Historial B', 'PE', '20510000002', 'PEN', 'America/Lima');

insert into public.profiles (id, organization_id, full_name, role) values
  ('51000000-0000-0000-0000-000000000001',
   '51000000-0000-0000-0000-000000000010', 'Administradora A', 'admin'),
  ('51000000-0000-0000-0000-000000000002',
   '51000000-0000-0000-0000-000000000020', 'Administradora B', 'admin'),
  ('51000000-0000-0000-0000-000000000003',
   '51000000-0000-0000-0000-000000000010', 'Ventas A', 'sales');

insert into public.clients
  (id, organization_id, legal_name, tax_id, credit_limit, credit_currency)
values
  ('51000000-0000-0000-0000-000000000100',
   '51000000-0000-0000-0000-000000000010', 'Cliente A', '20510000100', 5000, 'PEN'),
  ('51000000-0000-0000-0000-000000000200',
   '51000000-0000-0000-0000-000000000020', 'Cliente B', '20510000200', 5000, 'PEN');

insert into public.invoices
  (id, organization_id, client_id, number, issued_at, due_at, currency,
   original_amount, outstanding_amount, created_at)
values
  ('51000000-0000-0000-0000-000000001000',
   '51000000-0000-0000-0000-000000000010',
   '51000000-0000-0000-0000-000000000100',
   'F510-1', date '2026-07-01', date '2026-07-15', 'PEN', 1000, 700,
   timestamptz '2026-07-20 12:00:00+00'),
  ('51000000-0000-0000-0000-000000002000',
   '51000000-0000-0000-0000-000000000020',
   '51000000-0000-0000-0000-000000000200',
   'F510-2', date '2026-07-01', date '2026-07-15', 'PEN', 900, 900,
   timestamptz '2026-07-20 12:00:00+00');

insert into public.payment_promises
  (id, organization_id, invoice_id, promised_for, promised_amount, currency,
   note, created_at)
values
  ('51000000-0000-0000-0000-000000003000',
   '51000000-0000-0000-0000-000000000010',
   '51000000-0000-0000-0000-000000001000',
   date '2026-07-29', 400, 'PEN', 'Nota privada de promesa',
   timestamptz '2026-07-22 12:00:00+00');

insert into public.payments
  (id, organization_id, invoice_id, currency, amount, paid_at, method, reference)
values
  ('51000000-0000-0000-0000-000000004000',
   '51000000-0000-0000-0000-000000000010',
   '51000000-0000-0000-0000-000000001000',
   'PEN', 300, timestamptz '2026-07-23 12:00:00+00', 'transfer',
   'Referencia privada');

insert into public.message_events
  (id, organization_id, client_id, invoice_id, direction, channel,
   template_name, body, status, created_at)
values
  ('51000000-0000-0000-0000-000000005000',
   '51000000-0000-0000-0000-000000000010',
   '51000000-0000-0000-0000-000000000100',
   '51000000-0000-0000-0000-000000001000',
   'outbound', 'whatsapp', 'payment_reminder',
   'Contenido confidencial que no debe salir', 'sent',
   timestamptz '2026-07-24 12:00:00+00');

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '51000000-0000-0000-0000-000000000001', true
);

do $$
declare
  first_page jsonb;
  second_page jsonb;
  cursor_value jsonb;
  weekly_report jsonb;
  cross_tenant_state text;
begin
  weekly_report := public.weekly_value_report(date '2026-07-27');
  if (weekly_report->>'recoveredAmount')::numeric <> 300
     or (weekly_report->>'paidInvoiceCount')::integer <> 1
     or weekly_report->>'windowStart' <> '2026-07-21'
     or weekly_report->>'windowEnd' <> '2026-07-27' then
    raise exception 'El reporte semanal no respetó importe, conteo o ventana.';
  end if;
  first_page := public.client_activity_page(
    '51000000-0000-0000-0000-000000000100', null, null, 2
  );
  if jsonb_array_length(first_page->'items') <> 2
     or not (first_page->>'hasMore')::boolean then
    raise exception 'La primera página no respetó el límite o hasMore.';
  end if;
  if first_page::text like '%Contenido confidencial%'
     or first_page::text like '%Referencia privada%'
     or first_page::text like '%Nota privada%' then
    raise exception 'El historial expuso contenido sensible.';
  end if;
  if first_page#>>'{items,0,kind}' <> 'message'
     or first_page#>>'{items,1,kind}' <> 'payment' then
    raise exception 'El historial no está ordenado de forma estable.';
  end if;

  cursor_value := first_page->'nextCursor';
  second_page := public.client_activity_page(
    '51000000-0000-0000-0000-000000000100',
    (cursor_value->>'occurredAt')::timestamptz,
    cursor_value->>'key',
    2
  );
  if jsonb_array_length(second_page->'items') <> 2
     or (second_page->>'hasMore')::boolean then
    raise exception 'La segunda página no cerró correctamente la paginación.';
  end if;
  if second_page#>>'{items,0,kind}' <> 'promise'
     or second_page#>>'{items,1,kind}' <> 'invoice' then
    raise exception 'El cursor omitió o repitió actividades.';
  end if;

  begin
    perform public.client_activity_page(
      '51000000-0000-0000-0000-000000000200', null, null, 25
    );
  exception when others then
    cross_tenant_state := sqlstate;
  end;
  if cross_tenant_state is distinct from 'CC404' then
    raise exception
      'El acceso entre organizaciones no devolvió CC404: %',
      coalesce(cross_tenant_state, 'sin error');
  end if;
end
$$;

do $$
declare
  observed_state text;
begin
  begin
    perform public.create_invoice(
      '51000000-0000-0000-0000-000000009999',
      'F510-MISSING', date '2026-07-01', date '2026-07-30',
      'PEN', 100, 'client-activity-missing'
    );
  exception when others then
    observed_state := sqlstate;
  end;
  if observed_state is distinct from 'CC404' then
    raise exception 'create_invoice no emitió CC404: %', observed_state;
  end if;

  observed_state := null;
  begin
    perform public.create_invoice(
      '51000000-0000-0000-0000-000000000100',
      'F510-SHORT', date '2026-07-01', date '2026-07-30',
      'PEN', 100, 'short'
    );
  exception when others then
    observed_state := sqlstate;
  end;
  if observed_state is distinct from 'CCVAL' then
    raise exception 'create_invoice no emitió CCVAL: %', observed_state;
  end if;

  perform public.create_invoice(
    '51000000-0000-0000-0000-000000000100',
    'F510-IDEMPOTENT', date '2026-07-01', date '2026-07-30',
    'PEN', 100, 'client-activity-idempotency'
  );
  observed_state := null;
  begin
    perform public.create_invoice(
      '51000000-0000-0000-0000-000000000100',
      'F510-DIFFERENT', date '2026-07-01', date '2026-07-30',
      'PEN', 100, 'client-activity-idempotency'
    );
  exception when others then
    observed_state := sqlstate;
  end;
  if observed_state is distinct from 'CCIDM' then
    raise exception 'create_invoice no emitió CCIDM: %', observed_state;
  end if;

  observed_state := null;
  begin
    perform public.register_payment_promise(
      '51000000-0000-0000-0000-000000002000',
      date '2026-08-01', 100, 'PEN', null,
      'client-activity-promise'
    );
  exception when others then
    observed_state := sqlstate;
  end;
  if observed_state is distinct from 'CC404' then
    raise exception
      'register_payment_promise no emitió CC404: %', observed_state;
  end if;

  observed_state := null;
  begin
    perform public.register_payment(
      '51000000-0000-0000-0000-000000002000',
      100, 'PEN', 'transfer', null, 'client-activity-payment'
    );
  exception when others then
    observed_state := sqlstate;
  end;
  if observed_state is distinct from 'CCVAL' then
    raise exception 'register_payment no emitió CCVAL: %', observed_state;
  end if;
end
$$;

select set_config(
  'request.jwt.claim.sub',
  '51000000-0000-0000-0000-000000000003', true
);
do $$
declare
  observed_state text;
begin
  begin
    perform public.create_invoice(
      '51000000-0000-0000-0000-000000000100',
      'F510-FORBIDDEN', date '2026-07-01', date '2026-07-30',
      'PEN', 100, 'client-activity-forbidden'
    );
  exception when others then
    observed_state := sqlstate;
  end;
  if observed_state is distinct from 'CCFOR' then
    raise exception 'create_invoice no emitió CCFOR: %', observed_state;
  end if;
end
$$;

rollback;
