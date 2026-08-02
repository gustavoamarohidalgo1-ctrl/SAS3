\set ON_ERROR_STOP on

begin;

insert into auth.users (id) values
  ('10000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000002');

insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('10000000-0000-0000-0000-000000000010', 'Organización Uno', 'PE',
   '20111111111', 'PEN', 'America/Lima'),
  ('20000000-0000-0000-0000-000000000020', 'Organización Dos', 'CL',
   '20222222222', 'CLP', 'America/Santiago');

do $$
declare
  residency_mismatch_blocked boolean := false;
begin
  begin
    insert into public.organizations
      (name, country_code, tax_id, currency, timezone, data_region)
    values
      ('Residencia inválida', 'PE', '20999999999', 'PEN',
       'America/Lima', 'north-america');
  exception when foreign_key_violation then
    residency_mismatch_blocked := true;
  end;
  if not residency_mismatch_blocked then
    raise exception 'La base aceptó una residencia incompatible con el país.';
  end if;
end
$$;

insert into public.profiles (id, organization_id, full_name, role) values
  ('10000000-0000-0000-0000-000000000001',
   '10000000-0000-0000-0000-000000000010', 'Dueño Uno', 'owner'),
  ('20000000-0000-0000-0000-000000000002',
	   '20000000-0000-0000-0000-000000000020', 'Dueño Dos', 'owner');

insert into public.tax_connections
  (id, organization_id, country_code, provider_key, status, configured_at)
values
  ('10000000-0000-0000-0000-000000000110',
   '10000000-0000-0000-0000-000000000010',
   'PE', 'tax-pe-v1', 'active', now()),
  ('20000000-0000-0000-0000-000000000220',
   '20000000-0000-0000-0000-000000000020',
   'CL', 'tax-cl-v1', 'active', now());

insert into public.bank_connections
  (id, organization_id, currency, provider_key, status, configured_at)
values
  ('10000000-0000-0000-0000-000000000130',
   '10000000-0000-0000-0000-000000000010',
   'PEN', 'bank-open-finance-v1', 'active', now()),
  ('20000000-0000-0000-0000-000000000230',
   '20000000-0000-0000-0000-000000000020',
   'CLP', 'bank-aggregator-v1', 'active', now());

insert into public.clients
  (id, organization_id, legal_name, tax_id, credit_limit, credit_currency)
values
  ('10000000-0000-0000-0000-000000000100',
   '10000000-0000-0000-0000-000000000010', 'Cliente Uno', '20511111111',
   5000, 'PEN'),
  ('20000000-0000-0000-0000-000000000200',
   '20000000-0000-0000-0000-000000000020', 'Cliente Dos', '20522222222',
   5000, 'CLP');

insert into public.invoices
  (id, organization_id, client_id, number, issued_at, due_at, currency,
   original_amount, outstanding_amount)
values
  ('10000000-0000-0000-0000-000000001000',
   '10000000-0000-0000-0000-000000000010',
   '10000000-0000-0000-0000-000000000100',
   'F001-1', '2026-07-01', '2099-07-31', 'PEN', 1000, 1000),
  ('20000000-0000-0000-0000-000000002000',
   '20000000-0000-0000-0000-000000000020',
   '20000000-0000-0000-0000-000000000200',
   'F001-2', '2026-07-01', '2099-07-31', 'CLP', 2000, 2000);

do $$
declare
  fractional_clp_blocked boolean := false;
begin
  begin
    insert into public.invoices
      (organization_id, client_id, number, issued_at, due_at, currency,
       original_amount, outstanding_amount)
    values
      ('20000000-0000-0000-0000-000000000020',
       '20000000-0000-0000-0000-000000000200',
       'CLP-FRACTION', '2026-07-01', '2026-07-31', 'CLP', 10.50, 10.50);
  exception when check_violation then
    fractional_clp_blocked := true;
  end;
  if not fractional_clp_blocked then
    raise exception 'CLP aceptó fracciones que su unidad menor no permite.';
  end if;
end
$$;

update public.clients
set phone = '+51999111222', whatsapp_opt_in_at = now()
where id = '10000000-0000-0000-0000-000000000100';

insert into public.client_contacts
  (organization_id, client_id, name, phone, email, is_primary)
values
  ('10000000-0000-0000-0000-000000000010',
   '10000000-0000-0000-0000-000000000100',
   'Contacto a eliminar', '+51999888777', 'privacy@example.com', true);

insert into public.feature_flags (organization_id, key, enabled)
values
  ('10000000-0000-0000-0000-000000000010',
   'privacy_retention_v1', true),
  ('20000000-0000-0000-0000-000000000020',
   'privacy_retention_v1', false),
  ('10000000-0000-0000-0000-000000000010',
   'tax_sync_v1', true),
  ('20000000-0000-0000-0000-000000000020',
   'tax_sync_v1', false),
  ('10000000-0000-0000-0000-000000000010',
   'bank_sync_v1', true),
  ('20000000-0000-0000-0000-000000000020',
   'bank_sync_v1', false);

insert into public.outbox_consumers (name, event_types, max_attempts)
values ('test-retry', array['message.queued'], 3);

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '10000000-0000-0000-0000-000000000001',
  true
);
select set_config('request.jwt.claim.aal', 'aal2', true);

do $$
declare
  visible_invoices integer;
  visible_flags integer;
  visible_tax_connections integer;
  visible_bank_connections integer;
  cross_update_blocked boolean := false;
  cross_write_blocked boolean := false;
  direct_payment_blocked boolean := false;
  first_response jsonb;
  repeated_response jsonb;
  first_invoice_response jsonb;
  repeated_invoice_response jsonb;
  first_promise_response jsonb;
  repeated_promise_response jsonb;
  first_evaluation_response jsonb;
  repeated_evaluation_response jsonb;
  first_import_response jsonb;
  repeated_import_response jsonb;
  first_message_response jsonb;
  repeated_message_response jsonb;
  first_tax_response jsonb;
  repeated_tax_response jsonb;
  first_bank_response jsonb;
  repeated_bank_response jsonb;
  portfolio_response jsonb;
  invoice_page_response jsonb;
  cross_tenant_page_response jsonb;
  client_page_response jsonb;
  cross_tenant_client_response jsonb;
  client_window_response jsonb;
  client_risk_summary_response jsonb;
  currency_mismatch_blocked boolean := false;
begin
  select count(*) into visible_invoices from public.invoices;
  if visible_invoices <> 1 then
    raise exception 'RLS expuso % facturas; se esperaba 1.', visible_invoices;
  end if;
  portfolio_response := public.portfolio_summary();
  if (portfolio_response->>'currency') <> 'PEN'
    or (portfolio_response->>'openInvoiceCount')::integer <> 1
    or (portfolio_response->>'portfolio')::numeric <> 1000
    or (portfolio_response->>'overdueInvoiceCount')::integer <> 0
    or not (portfolio_response ? 'recoveredThisMonth')
    or (portfolio_response->>'recoveredThisMonth')::numeric <> 0
  then
    raise exception 'El resumen de cartera es inexacto o mezcló organizaciones: %.',
      portfolio_response;
  end if;
  invoice_page_response := public.search_invoice_page('', 'all', null, null, 1);
  if jsonb_array_length(invoice_page_response->'items') <> 1
    or invoice_page_response->'items'->0->'client'->>'name' <> 'Cliente Uno'
  then
    raise exception 'La página autoritativa no devolvió la factura propia: %.',
      invoice_page_response;
  end if;
  cross_tenant_page_response := public.search_invoice_page(
    'Cliente Dos', 'all', null, null, 50
  );
  if jsonb_array_length(cross_tenant_page_response->'items') <> 0
  then
    raise exception 'La búsqueda paginada expuso otra organización: %.',
      cross_tenant_page_response;
  end if;
  client_page_response := public.search_client_page('', null, null, 24);
  if jsonb_array_length(client_page_response->'items') <> 1
    or client_page_response->'items'->0->'client'->>'name' <> 'Cliente Uno'
    or (client_page_response->'items'->0->>'outstandingAmount')::numeric
      <> 1000
    or (client_page_response->'items'->0->>'availableCredit')::numeric
      <> 4000
    or client_page_response->'items'->0->>'risk' <> 'healthy'
  then
    raise exception 'El directorio financiero es inexacto: %.',
      client_page_response;
  end if;
  cross_tenant_client_response := public.search_client_page(
    'Cliente Dos', null, null, 24
  );
  if jsonb_array_length(cross_tenant_client_response->'items') <> 0 then
    raise exception 'El directorio expuso otra organización: %.',
      cross_tenant_client_response;
  end if;
  client_window_response := public.workspace_client_window(
    array['20000000-0000-0000-0000-000000000200'::uuid],
    array['20522222222'],
    100
  );
  if jsonb_array_length(client_window_response->'items') <> 1
    or client_window_response->'items'->0->>'name' <> 'Cliente Uno'
  then
    raise exception 'La ventana referenciada expuso otra organización: %.',
      client_window_response;
  end if;
  client_risk_summary_response := public.client_risk_summary();
  if (client_risk_summary_response->>'totalClients')::integer <> 1
    or (client_risk_summary_response->>'healthyClients')::integer <> 1
    or (client_risk_summary_response->>'watchClients')::integer <> 0
    or (client_risk_summary_response->>'criticalClients')::integer <> 0
  then
    raise exception 'El resumen de riesgo mezcló o clasificó mal clientes: %.',
      client_risk_summary_response;
  end if;
  select count(*) into visible_flags
  from public.feature_flags
  where key = 'privacy_retention_v1';
  if visible_flags <> 2 then
    raise exception 'RLS expuso % flags; se esperaban global y propio.',
      visible_flags;
  end if;
  select count(*) into visible_tax_connections
  from public.tax_connections;
  if visible_tax_connections <> 1 then
    raise exception 'RLS expuso % conexiones tributarias; se esperaba 1.',
      visible_tax_connections;
  end if;
  select count(*) into visible_bank_connections
  from public.bank_connections;
  if visible_bank_connections <> 1 then
    raise exception 'RLS expuso % conexiones bancarias; se esperaba 1.',
      visible_bank_connections;
  end if;

  begin
    update public.invoices
    set number = 'ATAQUE-CRUZADO'
    where id = '20000000-0000-0000-0000-000000002000';
  exception when insufficient_privilege then
    cross_update_blocked := true;
  end;
  if not cross_update_blocked then
    raise exception 'El navegador pudo actualizar facturas directamente.';
  end if;

  begin
    insert into public.invoices
      (organization_id, client_id, number, issued_at, due_at, currency,
       original_amount, outstanding_amount)
    values
      ('20000000-0000-0000-0000-000000000020',
       '20000000-0000-0000-0000-000000000200',
       'ATAQUE-INSERT', '2026-07-01', '2026-07-31', 'PEN', 100, 100);
  exception when insufficient_privilege then
    cross_write_blocked := true;
  end;
  if not cross_write_blocked then
    raise exception 'RLS permitió insertar para otra organización.';
  end if;

  begin
    insert into public.payments
      (organization_id, invoice_id, idempotency_key, currency, amount,
       paid_at, method, created_by)
    values
      ('10000000-0000-0000-0000-000000000010',
       '10000000-0000-0000-0000-000000001000',
       'direct-payment', 'PEN', 1, now(), 'cash',
       '10000000-0000-0000-0000-000000000001');
  exception when insufficient_privilege then
    direct_payment_blocked := true;
  end;
  if not direct_payment_blocked then
    raise exception 'El navegador pudo insertar un pago sin el RPC.';
  end if;

  first_response := public.register_payment(
    '10000000-0000-0000-0000-000000001000',
    400,
    'PEN',
    'transfer',
    'BCP-TEST',
    'payment-command-001'
  );
  repeated_response := public.register_payment(
    '10000000-0000-0000-0000-000000001000',
    400,
    'PEN',
    'transfer',
    'BCP-TEST',
    'payment-command-001'
  );
  if first_response->>'paymentId' <> repeated_response->>'paymentId' then
    raise exception 'La repetición idempotente creó otra respuesta.';
  end if;

  first_invoice_response := public.create_invoice(
    '10000000-0000-0000-0000-000000000100',
    'F001-NEW',
    '2026-07-10',
    '2099-08-10',
    'PEN',
    700,
    'invoice-command-001'
  );
  repeated_invoice_response := public.create_invoice(
    '10000000-0000-0000-0000-000000000100',
    'F001-NEW',
    '2026-07-10',
    '2099-08-10',
    'PEN',
    700,
    'invoice-command-001'
  );
  if first_invoice_response->>'invoiceId'
     <> repeated_invoice_response->>'invoiceId' then
    raise exception 'La factura no fue idempotente.';
  end if;

  first_promise_response := public.register_payment_promise(
    '10000000-0000-0000-0000-000000001000',
    '2026-08-15',
    600,
    'PEN',
    'Pago confirmado',
    'promise-command-001'
  );
  repeated_promise_response := public.register_payment_promise(
    '10000000-0000-0000-0000-000000001000',
    '2026-08-15',
    600,
    'PEN',
    'Pago confirmado',
    'promise-command-001'
  );
  if first_promise_response->>'promiseId'
     <> repeated_promise_response->>'promiseId' then
    raise exception 'La promesa no fue idempotente.';
  end if;

  first_evaluation_response := public.record_credit_evaluation(
    '10000000-0000-0000-0000-000000000100',
    1000,
    'PEN',
    'evaluation-command-001'
  );
  repeated_evaluation_response := public.record_credit_evaluation(
    '10000000-0000-0000-0000-000000000100',
    1000,
    'PEN',
    'evaluation-command-001'
  );
  if first_evaluation_response->>'evaluationId'
     <> repeated_evaluation_response->>'evaluationId' then
    raise exception 'La evaluación no fue idempotente.';
  end if;
  if (first_evaluation_response->>'availableCredit')::numeric <> 3700
    or first_evaluation_response->>'risk' <> 'healthy'
    or first_evaluation_response->>'decision' <> 'approved'
    or first_evaluation_response->>'rationale'
      <> 'Cuenta saludable y crédito suficiente.'
  then
    raise exception 'La respuesta no devolvió la decisión autoritativa: %.',
      first_evaluation_response;
  end if;

  begin
    perform public.register_payment_promise(
      '10000000-0000-0000-0000-000000001000',
      '2026-08-16',
      100,
      'USD',
      null,
      'promise-currency-attack'
    );
  exception when others then
    currency_mismatch_blocked := true;
  end;
  if not currency_mismatch_blocked then
    raise exception 'El RPC aceptó una promesa en otra moneda.';
  end if;

  first_import_response := public.import_invoices(
    jsonb_build_array(jsonb_build_object(
      'clientId', '10000000-0000-0000-0000-000000000100',
      'number', 'F001-IMPORT',
      'issuedAt', '2026-07-15',
      'dueAt', '2026-08-15',
      'amount', 300
    )),
    'PEN',
    'import-command-001'
  );
  repeated_import_response := public.import_invoices(
    jsonb_build_array(jsonb_build_object(
      'clientId', '10000000-0000-0000-0000-000000000100',
      'number', 'F001-IMPORT',
      'issuedAt', '2026-07-15',
      'dueAt', '2026-08-15',
      'amount', 300
    )),
    'PEN',
    'import-command-001'
  );
  if first_import_response->>'importId'
     <> repeated_import_response->>'importId' then
    raise exception 'La importación no fue idempotente.';
  end if;

  first_tax_response := public.enqueue_tax_sync(
    '2026-07-01',
    '2026-07-31',
    'tax-command-001'
  );
  repeated_tax_response := public.enqueue_tax_sync(
    '2026-07-01',
    '2026-07-31',
    'tax-command-001'
  );
  if first_tax_response->>'jobId' <> repeated_tax_response->>'jobId'
     or repeated_tax_response->>'duplicate' <> 'true' then
    raise exception 'La sincronización tributaria no fue idempotente.';
  end if;

  first_bank_response := public.enqueue_bank_sync(
    '2026-07-01',
    '2026-07-31',
    'bank-command-001'
  );
  repeated_bank_response := public.enqueue_bank_sync(
    '2026-07-01',
    '2026-07-31',
    'bank-command-001'
  );
  if first_bank_response->>'jobId' <> repeated_bank_response->>'jobId'
     or repeated_bank_response->>'duplicate' <> 'true' then
    raise exception 'La sincronización bancaria no fue idempotente.';
  end if;

  first_message_response := public.enqueue_whatsapp_message(
    '10000000-0000-0000-0000-000000000100',
    '10000000-0000-0000-0000-000000001000',
    'payment_reminder',
    'es',
    'message-command-001'
  );
  repeated_message_response := public.enqueue_whatsapp_message(
    '10000000-0000-0000-0000-000000000100',
    '10000000-0000-0000-0000-000000001000',
    'payment_reminder',
    'es',
    'message-command-001'
  );
  if first_message_response->>'messageId'
     <> repeated_message_response->>'messageId' then
    raise exception 'El mensaje encolado no fue idempotente.';
  end if;

  cross_write_blocked := false;
  begin
    perform public.register_payment(
      '20000000-0000-0000-0000-000000002000',
      100,
      'PEN',
      'transfer',
      null,
      'payment-command-002'
    );
  exception when others then
    cross_write_blocked := true;
  end;
  if not cross_write_blocked then
    raise exception 'El RPC permitió pagar una factura de otra organización.';
  end if;

  cross_write_blocked := false;
  begin
    perform public.create_invoice(
      '20000000-0000-0000-0000-000000000200',
      'ATTACK-RPC',
      '2026-07-01',
      '2026-07-31',
      'PEN',
      100,
      'invoice-command-attack'
    );
  exception when others then
    cross_write_blocked := true;
  end;
  if not cross_write_blocked then
    raise exception 'El RPC permitió facturar a un cliente ajeno.';
  end if;

  cross_write_blocked := false;
  begin
    perform public.enqueue_whatsapp_message(
      '20000000-0000-0000-0000-000000000200',
      null,
      'payment_reminder',
      'es',
      'message-command-attack'
    );
  exception when others then
    cross_write_blocked := true;
  end;
  if not cross_write_blocked then
    raise exception 'El RPC permitió encolar un mensaje para un cliente ajeno.';
  end if;
end
$$;

reset role;

set local role service_role;
do $$
declare
  tax_job record;
  bank_job record;
begin
  if (
    select count(*) from public.claim_message_events('test-worker', 10)
  ) <> 1 then
    raise exception 'El worker no reclamó exactamente un mensaje.';
  end if;
  if (
    select count(*) from public.claim_message_events('other-worker', 10)
  ) <> 0 then
    raise exception 'Dos workers reclamaron el mismo mensaje.';
  end if;

  select * into tax_job
  from public.claim_tax_sync_jobs('tax-worker', 10);
  if tax_job.job_id is null then
    raise exception 'El worker tributario no reclamó el trabajo.';
  end if;
  if (
    select count(*) from public.claim_tax_sync_jobs('other-tax-worker', 10)
  ) <> 0 then
    raise exception 'Dos workers reclamaron el mismo trabajo tributario.';
  end if;
  if not public.complete_tax_sync_job(
    tax_job.job_id,
    'tax-worker',
    true,
    jsonb_build_array(
      jsonb_build_object(
        'externalId', 'tax-document-001',
        'clientTaxId', '20-51111111-1',
        'number', 'F-TAX-001',
        'issuedAt', '2026-07-01',
        'dueAt', '2026-07-31',
        'currency', 'PEN',
        'amount', 123.45
      ),
      jsonb_build_object(
        'externalId', 'tax-document-002',
        'clientTaxId', '20999999999',
        'number', 'F-TAX-002',
        'issuedAt', '2026-07-02',
        'dueAt', '2026-08-01',
        'currency', 'PEN',
        'amount', 55.50
      ),
      jsonb_build_object(
        'externalId', 'tax-document-003',
        'clientTaxId', '20511111111',
        'number', 'F001-1',
        'issuedAt', '2026-07-03',
        'dueAt', '2026-08-02',
        'currency', 'PEN',
        'amount', 99.90
      )
    ),
    null
  ) then
    raise exception 'El worker tributario no completó su lease.';
  end if;

  select * into bank_job
  from public.claim_bank_sync_jobs('bank-worker', 10);
  if bank_job.job_id is null then
    raise exception 'El worker bancario no reclamó el trabajo.';
  end if;
  if (
    select count(*) from public.claim_bank_sync_jobs('other-bank-worker', 10)
  ) <> 0 then
    raise exception 'Dos workers reclamaron el mismo trabajo bancario.';
  end if;
  if not public.complete_bank_sync_job(
    bank_job.job_id,
    'bank-worker',
    true,
    jsonb_build_array(
      jsonb_build_object(
        'externalId', 'bank-movement-001',
        'occurredAt', '2026-07-27T10:00:00-05:00',
        'amount', 600,
        'currency', 'PEN',
        'direction', 'credit',
        'reference', 'Pago factura F001-1'
      ),
      jsonb_build_object(
        'externalId', 'bank-movement-002',
        'occurredAt', '2026-07-28T10:00:00-05:00',
        'amount', 9999,
        'currency', 'PEN',
        'direction', 'credit',
        'reference', 'Abono no identificado'
      ),
      jsonb_build_object(
        'externalId', 'bank-movement-003',
        'occurredAt', '2026-07-29T10:00:00-05:00',
        'amount', 50,
        'currency', 'PEN',
        'direction', 'debit',
        'reference', 'Comisión bancaria'
      )
    ),
    null
  ) then
    raise exception 'El worker bancario no completó su lease.';
  end if;
end
$$;
reset role;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '10000000-0000-0000-0000-000000000001',
  true
);
do $$
declare
  import_document_id uuid;
  missing_client_document_id uuid;
  duplicate_document_id uuid;
  first_import jsonb;
  repeated_import jsonb;
  first_rejection jsonb;
  repeated_rejection jsonb;
  direct_update_blocked boolean := false;
  missing_client_blocked boolean := false;
  duplicate_number_blocked boolean := false;
  cross_tenant_blocked boolean := false;
  reused_key_blocked boolean := false;
begin
  select id into import_document_id
  from public.tax_documents_staging
  where external_id = 'tax-document-001';
  select id into missing_client_document_id
  from public.tax_documents_staging
  where external_id = 'tax-document-002';
  select id into duplicate_document_id
  from public.tax_documents_staging
  where external_id = 'tax-document-003';
  if import_document_id is null
     or missing_client_document_id is null
     or duplicate_document_id is null then
    raise exception 'RLS no expuso los tres documentos tributarios propios.';
  end if;

  begin
    update public.tax_documents_staging
    set status = 'rejected',
        reviewed_at = now(),
        rejection_reason = 'Escritura directa'
    where id = import_document_id;
  exception when insufficient_privilege then
    direct_update_blocked := true;
  end;
  if not direct_update_blocked then
    raise exception 'El navegador pudo revisar staging sin el RPC.';
  end if;

  first_import := public.review_tax_document(
    import_document_id,
    'import',
    'tax-review-import-001',
    null
  );
  repeated_import := public.review_tax_document(
    import_document_id,
    'import',
    'tax-review-import-001',
    null
  );
  if first_import->>'invoiceId' <> repeated_import->>'invoiceId'
     or first_import->>'status' <> 'imported' then
    raise exception 'La promoción tributaria no fue idempotente.';
  end if;

  begin
    perform public.review_tax_document(
      import_document_id,
      'reject',
      'tax-review-import-001',
      'Reutilización maliciosa'
    );
  exception when others then
    reused_key_blocked := true;
  end;
  if not reused_key_blocked then
    raise exception 'La clave idempotente aceptó otra decisión.';
  end if;

  begin
    perform public.review_tax_document(
      missing_client_document_id,
      'import',
      'tax-review-missing-001',
      null
    );
  exception when others then
    missing_client_blocked := true;
  end;
  if not missing_client_blocked then
    raise exception 'Se importó un documento sin cliente fiscal coincidente.';
  end if;

  first_rejection := public.review_tax_document(
    missing_client_document_id,
    'reject',
    'tax-review-reject-001',
    'El cliente no pertenece a nuestra cartera.'
  );
  repeated_rejection := public.review_tax_document(
    missing_client_document_id,
    'reject',
    'tax-review-reject-001',
    'El cliente no pertenece a nuestra cartera.'
  );
  if first_rejection <> repeated_rejection
     or first_rejection->>'status' <> 'rejected' then
    raise exception 'El rechazo tributario no fue idempotente.';
  end if;

  begin
    perform public.review_tax_document(
      duplicate_document_id,
      'import',
      'tax-review-duplicate-001',
      null
    );
  exception when others then
    duplicate_number_blocked := true;
  end;
  if not duplicate_number_blocked then
    raise exception 'Se importó un número de factura duplicado.';
  end if;

  perform set_config(
    'request.jwt.claim.sub',
    '20000000-0000-0000-0000-000000000002',
    true
  );
  begin
    perform public.review_tax_document(
      duplicate_document_id,
      'reject',
      'tax-review-cross-tenant-001',
      'Intento entre organizaciones'
    );
  exception when others then
    cross_tenant_blocked := true;
  end;
  perform set_config(
    'request.jwt.claim.sub',
    '10000000-0000-0000-0000-000000000001',
    true
  );
  if not cross_tenant_blocked then
    raise exception 'El RPC revisó un documento de otra organización.';
  end if;

  if (
    select source_kind <> 'tax_document'
      or source_provider <> 'tax-pe-v1'
      or source_external_id <> 'tax-document-001'
    from public.invoices
    where id = (first_import->>'invoiceId')::uuid
  ) then
    raise exception 'La factura perdió la procedencia tributaria durable.';
  end if;
  if (
    select status <> 'imported'
      or imported_invoice_id <> (first_import->>'invoiceId')::uuid
      or reviewed_by <> '10000000-0000-0000-0000-000000000001'::uuid
      or reviewed_at is null
    from public.tax_documents_staging
    where id = import_document_id
  ) then
    raise exception 'El staging no conservó su decisión de importación.';
  end if;
  if (
    select status <> 'rejected'
      or rejection_reason <> 'El cliente no pertenece a nuestra cartera.'
      or reviewed_at is null
    from public.tax_documents_staging
    where id = missing_client_document_id
  ) then
    raise exception 'El staging no conservó el rechazo motivado.';
  end if;
  if (
    select status <> 'pending'
    from public.tax_documents_staging
    where id = duplicate_document_id
  ) then
    raise exception 'El duplicado no permaneció pendiente para corregirse.';
  end if;
end
$$;
reset role;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '10000000-0000-0000-0000-000000000001',
  true
);
do $$
declare
  reconcilable_id uuid;
  oversized_id uuid;
  debit_id uuid;
  first_reconciliation jsonb;
  repeated_reconciliation jsonb;
  first_ignore jsonb;
  repeated_ignore jsonb;
  direct_update_blocked boolean := false;
  overpayment_blocked boolean := false;
  debit_blocked boolean := false;
  reused_key_blocked boolean := false;
  cross_tenant_blocked boolean := false;
begin
  select id into reconcilable_id
  from public.bank_movements
  where external_id = 'bank-movement-001';
  select id into oversized_id
  from public.bank_movements
  where external_id = 'bank-movement-002';
  select id into debit_id
  from public.bank_movements
  where external_id = 'bank-movement-003';
  if reconcilable_id is null or oversized_id is null or debit_id is null then
    raise exception 'RLS no expuso los tres movimientos bancarios propios.';
  end if;

  begin
    update public.bank_movements
    set status = 'ignored',
        reviewed_at = now(),
        ignored_reason = 'Escritura directa'
    where id = reconcilable_id;
  exception when insufficient_privilege then
    direct_update_blocked := true;
  end;
  if not direct_update_blocked then
    raise exception 'El navegador pudo conciliar sin el RPC.';
  end if;

  first_reconciliation := public.review_bank_movement(
    reconcilable_id,
    'reconcile',
    '10000000-0000-0000-0000-000000001000',
    'bank-review-reconcile-001',
    null
  );
  repeated_reconciliation := public.review_bank_movement(
    reconcilable_id,
    'reconcile',
    '10000000-0000-0000-0000-000000001000',
    'bank-review-reconcile-001',
    null
  );
  if first_reconciliation <> repeated_reconciliation
     or first_reconciliation->>'status' <> 'reconciled'
     or (first_reconciliation->>'remainingBalance')::numeric <> 0 then
    raise exception 'La conciliación bancaria no fue idempotente.';
  end if;

  begin
    perform public.review_bank_movement(
      reconcilable_id,
      'ignore',
      null,
      'bank-review-reconcile-001',
      'Cambio malicioso de decisión'
    );
  exception when others then
    reused_key_blocked := true;
  end;
  if not reused_key_blocked then
    raise exception 'La clave bancaria aceptó otra decisión.';
  end if;

  begin
    perform public.review_bank_movement(
      oversized_id,
      'reconcile',
      '10000000-0000-0000-0000-000000001000',
      'bank-review-overpayment-001',
      null
    );
  exception when others then
    overpayment_blocked := true;
  end;
  if not overpayment_blocked then
    raise exception 'La conciliación descartó silenciosamente un excedente.';
  end if;

  begin
    perform public.review_bank_movement(
      debit_id,
      'reconcile',
      '10000000-0000-0000-0000-000000001000',
      'bank-review-debit-001',
      null
    );
  exception when others then
    debit_blocked := true;
  end;
  if not debit_blocked then
    raise exception 'Un débito bancario se convirtió en pago.';
  end if;

  perform set_config(
    'request.jwt.claim.sub',
    '20000000-0000-0000-0000-000000000002',
    true
  );
  begin
    perform public.review_bank_movement(
      oversized_id,
      'ignore',
      null,
      'bank-review-cross-tenant-001',
      'Intento entre organizaciones'
    );
  exception when others then
    cross_tenant_blocked := true;
  end;
  perform set_config(
    'request.jwt.claim.sub',
    '10000000-0000-0000-0000-000000000001',
    true
  );
  if not cross_tenant_blocked then
    raise exception 'El RPC concilió un movimiento de otra organización.';
  end if;

  first_ignore := public.review_bank_movement(
    oversized_id,
    'ignore',
    null,
    'bank-review-ignore-001',
    'El importe no corresponde a una cuenta por cobrar.'
  );
  repeated_ignore := public.review_bank_movement(
    oversized_id,
    'ignore',
    null,
    'bank-review-ignore-001',
    'El importe no corresponde a una cuenta por cobrar.'
  );
  if first_ignore <> repeated_ignore
     or first_ignore->>'status' <> 'ignored' then
    raise exception 'La exclusión bancaria no fue idempotente.';
  end if;
  perform public.review_bank_movement(
    debit_id,
    'ignore',
    null,
    'bank-review-ignore-debit-001',
    'Es una comisión y no un abono de cliente.'
  );

  if (
    select status <> 'reconciled'
      or matched_invoice_id
        <> '10000000-0000-0000-0000-000000001000'::uuid
      or reconciled_payment_id
        <> (first_reconciliation->>'paymentId')::uuid
      or reviewed_by
        <> '10000000-0000-0000-0000-000000000001'::uuid
      or reviewed_at is null
      or reconciled_at is null
    from public.bank_movements
    where id = reconcilable_id
  ) then
    raise exception 'El movimiento no conservó su conciliación durable.';
  end if;
  if (
    select status <> 'ignored'
      or ignored_reason
        <> 'El importe no corresponde a una cuenta por cobrar.'
      or reviewed_at is null
      or reconciled_at is not null
    from public.bank_movements
    where id = oversized_id
  ) then
    raise exception 'El movimiento no conservó su exclusión motivada.';
  end if;
  if (
    select count(*) <> 1
    from public.payments
    where id = (first_reconciliation->>'paymentId')::uuid
      and invoice_id = '10000000-0000-0000-0000-000000001000'
      and amount = 600
      and currency = 'PEN'
  ) then
    raise exception 'La conciliación no creó un único pago financiero.';
  end if;
end
$$;
reset role;

do $$
declare
  terminal_mutation_blocked boolean := false;
begin
  begin
    update public.bank_movements
    set reference = 'Alteración posterior'
    where external_id = 'bank-movement-001';
  exception when others then
    terminal_mutation_blocked := true;
  end;
  if not terminal_mutation_blocked then
    raise exception 'Un movimiento conciliado pudo reescribirse.';
  end if;
end
$$;

update public.clients
set deleted_at = '2026-01-01T00:00:00Z'
where id = '10000000-0000-0000-0000-000000000100';

update public.message_events
set provider_message_id = 'provider-sensitive-id',
    body = 'Contenido personal que debe eliminarse',
    last_error = 'Error con dato personal',
    created_at = '2026-01-01T00:00:00Z'
where organization_id = '10000000-0000-0000-0000-000000000010';

set local role service_role;
do $$
declare
  health record;
  retry_delivery public.outbox_deliveries%rowtype;
  retention_response jsonb;
  repeated_retention_response jsonb;
begin
  if public.fanout_outbox_events('fanout-worker', 100) <> 16 then
    raise exception 'El dispatcher no distribuyó los dieciséis eventos.';
  end if;
  if public.fanout_outbox_events('other-fanout-worker', 100) <> 0 then
    raise exception 'El dispatcher volvió a distribuir eventos publicados.';
  end if;
  select * into retry_delivery
  from public.claim_outbox_deliveries('test-retry', 'retry-worker', 10);
  if retry_delivery.id is null then
    raise exception 'El consumidor adicional no recibió el evento.';
  end if;
  if not public.complete_outbox_delivery(
    retry_delivery.id,
    'retry-worker',
    false,
    'Fallo simulado'
  ) then
    raise exception 'No se pudo registrar el fallo de entrega.';
  end if;
  if (
    select count(*)
    from public.claim_outbox_deliveries(
      'test-retry',
      'early-retry-worker',
      10
    )
  ) <> 0 then
    raise exception 'La entrega ignoró el backoff configurado.';
  end if;
  if public.project_operational_metrics('metrics-worker', 100) <> 16 then
    raise exception 'La proyección no consumió las dieciséis entregas.';
  end if;
  if public.project_operational_metrics('other-metrics-worker', 100) <> 0 then
    raise exception 'La proyección consumió dos veces las mismas entregas.';
  end if;
  select * into health from public.operational_health();
  if health.outbox_pending <> 0 or health.deliveries_failed <> 1 then
    raise exception 'La salud operativa no detectó el fallo simulado.';
  end if;

  retention_response := public.apply_retention_policies(
    '2035-01-02T00:00:00Z',
    100
  );
  repeated_retention_response := public.apply_retention_policies(
    '2035-01-02T12:00:00Z',
    100
  );
  if (retention_response->>'processedOrganizations')::integer <> 1
     or (repeated_retention_response->>'processedOrganizations')::integer <> 0
  then
    raise exception 'La retención diaria no fue idempotente.';
  end if;
end
$$;
reset role;

do $$
declare
  tables_without_rls text[];
begin
  select coalesce(array_agg(class.relname order by class.relname), '{}'::text[])
  into tables_without_rls
  from pg_class class
  join pg_namespace namespace on namespace.oid = class.relnamespace
  where namespace.nspname = 'public'
    and class.relkind in ('r', 'p')
    and exists (
      select 1
      from pg_attribute attribute
      where attribute.attrelid = class.oid
        and attribute.attname = 'organization_id'
        and attribute.attnum > 0
        and not attribute.attisdropped
    )
    and not class.relrowsecurity;
  if cardinality(tables_without_rls) > 0 then
    raise exception 'Tablas multiempresa sin RLS: %.', tables_without_rls;
  end if;
end
$$;

do $$
begin
  if (select count(*) from public.payments) <> 2 then
    raise exception 'La idempotencia no conservó los dos pagos legítimos.';
  end if;
  if (select outstanding_amount from public.invoices
      where id = '10000000-0000-0000-0000-000000001000') <> 0 then
    raise exception 'El saldo transaccional es incorrecto.';
  end if;
  if (select count(*) from public.invoices) <> 5 then
    raise exception 'Las facturas autoritativas no son las esperadas.';
  end if;
  if (select count(*) from public.payment_promises) <> 1 then
    raise exception 'La idempotencia no conservó una única promesa.';
  end if;
  if (
    select kept is distinct from true
    from public.payment_promises
    limit 1
  ) then
    raise exception 'El pago conciliado no cumplió la promesa asociada.';
  end if;
  if (select count(*) from public.credit_evaluations) <> 1 then
    raise exception 'La idempotencia no conservó una única evaluación.';
  end if;
  if (
    select available_credit <> 3700 or decision <> 'approved'
    from public.credit_evaluations
    limit 1
  ) then
    raise exception 'La evaluación no fue calculada por el servidor.';
  end if;
  if (select count(*) from public.message_events) <> 1 then
    raise exception 'El mensaje idempotente no quedó en una única cola.';
  end if;
  if (select attempts from public.message_events limit 1) <> 1 then
    raise exception 'El reclamo del worker no incrementó los intentos.';
  end if;
  if (select count(*) from public.outbox_events) <> 16 then
    raise exception 'Las mutaciones no produjeron dieciséis eventos Outbox.';
  end if;
  if (
    select count(*) from public.outbox_events where published_at is not null
  ) <> 16 then
    raise exception 'El dispatcher no publicó todos los eventos.';
  end if;
  if (
    select count(*) from public.outbox_deliveries where status = 'delivered'
  ) <> 16 then
    raise exception 'Las entregas Outbox no terminaron correctamente.';
  end if;
  if (
    select count(*) from public.outbox_deliveries where status = 'failed'
  ) <> 1 then
    raise exception 'El fallo reintentable no quedó registrado.';
  end if;
  if (
    select coalesce(sum(event_count), 0) from public.event_metrics_hourly
  ) <> 16 then
    raise exception 'La proyección de métricas no conserva el conteo.';
  end if;
  if (select count(*) from public.audit_events) <> 17 then
    raise exception 'Las mutaciones y la retención no produjeron diecisiete auditorías.';
  end if;
  if (
    select tax_id is not null
      or phone is not null
      or contact_name is not null
      or whatsapp_opt_in_at is not null
      or not do_not_contact
    from public.clients
    where id = '10000000-0000-0000-0000-000000000100'
  ) then
    raise exception 'La retención no anonimizó los datos del cliente.';
  end if;
  if exists (
    select 1 from public.client_contacts
    where client_id = '10000000-0000-0000-0000-000000000100'
  ) then
    raise exception 'La retención conservó contactos personales vencidos.';
  end if;
  if exists (
    select 1 from public.message_events
    where organization_id = '10000000-0000-0000-0000-000000000010'
      and (
        provider_message_id is not null
        or idempotency_key is not null
        or request_hash is not null
        or body is not null
        or last_error is not null
      )
  ) then
    raise exception 'La retención conservó contenido personal de mensajería.';
  end if;
  if (select count(*) from public.retention_runs) <> 1 then
    raise exception 'La retención no conservó una única evidencia diaria.';
  end if;
  if (
    select tax_documents_deleted <> 3
    from public.retention_runs
    limit 1
  ) then
    raise exception 'La retención no acreditó el staging tributario eliminado.';
  end if;
  if (
    select status <> 'completed' or attempts <> 1
    from public.tax_sync_jobs
    limit 1
  ) then
    raise exception 'El trabajo tributario no terminó una sola vez.';
  end if;
  if (select count(*) from public.tax_documents_staging) <> 0 then
    raise exception 'La retención conservó staging tributario vencido.';
  end if;
  if (
    select status <> 'completed' or attempts <> 1
    from public.bank_sync_jobs
    limit 1
  ) then
    raise exception 'El trabajo bancario no terminó una sola vez.';
  end if;
  if (select count(*) from public.bank_movements) <> 3 then
    raise exception 'La conciliación perdió movimientos bancarios autoritativos.';
  end if;
  if (
    select count(*) <> 1
    from public.bank_movements
    where status = 'reconciled'
  ) or (
    select count(*) <> 2
    from public.bank_movements
    where status = 'ignored'
  ) then
    raise exception 'Los estados finales bancarios no son los esperados.';
  end if;
end
$$;

insert into public.tax_sync_jobs
  (id, organization_id, connection_id, idempotency_key, request_hash,
   date_from, date_to)
values
  ('10000000-0000-0000-0000-000000000120',
   '10000000-0000-0000-0000-000000000010',
   '10000000-0000-0000-0000-000000000110',
   'tax-retry-command', repeat('a', 64), '2026-06-01', '2026-06-30');

set local role service_role;
do $$
declare
  retry_job record;
begin
  select * into retry_job
  from public.claim_tax_sync_jobs('tax-retry-worker', 1);
  if retry_job.job_id is null then
    raise exception 'El worker no reclamó el reintento tributario.';
  end if;
  if not public.complete_tax_sync_job(
    retry_job.job_id,
    'tax-retry-worker',
    false,
    '[]'::jsonb,
    'Fallo tributario simulado'
  ) then
    raise exception 'No se pudo registrar el fallo tributario.';
  end if;
  if (
    select count(*)
    from public.claim_tax_sync_jobs('tax-retry-too-early', 10)
  ) <> 0 then
    raise exception 'El trabajo tributario ignoró el backoff.';
  end if;
end
$$;
reset role;

do $$
begin
  if (
    select status <> 'failed'
      or attempts <> 1
      or available_at <= created_at
      or last_error <> 'Fallo tributario simulado'
    from public.tax_sync_jobs
    where id = '10000000-0000-0000-0000-000000000120'
  ) then
    raise exception 'El fallo tributario no conservó estado reintentable.';
  end if;
end
$$;

insert into public.bank_sync_jobs
  (id, organization_id, connection_id, idempotency_key, request_hash,
   date_from, date_to)
values
  ('10000000-0000-0000-0000-000000000140',
   '10000000-0000-0000-0000-000000000010',
   '10000000-0000-0000-0000-000000000130',
   'bank-retry-command', repeat('b', 64), '2026-06-01', '2026-06-30');

set local role service_role;
do $$
declare
  retry_job record;
begin
  select * into retry_job
  from public.claim_bank_sync_jobs('bank-retry-worker', 1);
  if retry_job.job_id is null then
    raise exception 'El worker no reclamó el reintento bancario.';
  end if;
  if not public.complete_bank_sync_job(
    retry_job.job_id,
    'bank-retry-worker',
    false,
    '[]'::jsonb,
    'Fallo bancario simulado'
  ) then
    raise exception 'No se pudo registrar el fallo bancario.';
  end if;
  if (
    select count(*)
    from public.claim_bank_sync_jobs('bank-retry-too-early', 10)
  ) <> 0 then
    raise exception 'El trabajo bancario ignoró el backoff.';
  end if;
end
$$;
reset role;

do $$
begin
  if (
    select status <> 'failed'
      or attempts <> 1
      or available_at <= created_at
      or last_error <> 'Fallo bancario simulado'
    from public.bank_sync_jobs
    where id = '10000000-0000-0000-0000-000000000140'
  ) then
    raise exception 'El fallo bancario no conservó estado reintentable.';
  end if;
end
$$;

rollback;
