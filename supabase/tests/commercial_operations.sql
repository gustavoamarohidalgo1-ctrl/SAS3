\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
  ('52000000-0000-0000-0000-000000000001'),
  ('52000000-0000-0000-0000-000000000002'),
  ('52000000-0000-0000-0000-000000000003');
insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('52000000-0000-0000-0000-000000000010',
   'Organización Comercial A', 'PE', '20520000001', 'PEN', 'America/Lima'),
  ('52000000-0000-0000-0000-000000000020',
   'Organización Comercial B', 'PE', '20520000002', 'PEN', 'America/Lima');
insert into public.profiles (id, organization_id, full_name, role) values
  ('52000000-0000-0000-0000-000000000001',
   '52000000-0000-0000-0000-000000000010', 'Administradora A', 'admin'),
  ('52000000-0000-0000-0000-000000000002',
   '52000000-0000-0000-0000-000000000010', 'Vendedor A', 'sales'),
  ('52000000-0000-0000-0000-000000000003',
   '52000000-0000-0000-0000-000000000020', 'Vendedor B', 'sales');
insert into public.clients (
  id, organization_id, legal_name, credit_limit, credit_currency
) values (
  '52000000-0000-0000-0000-000000000100',
  '52000000-0000-0000-0000-000000000010', 'Cliente Comercial', 1000, 'PEN'
);

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '52000000-0000-0000-0000-000000000001', true
);
select set_config('request.jwt.claim.aal', 'aal2', true);

do $$
declare
  created jsonb;
  excess jsonb;
  observed_state text;
  workspace jsonb;
  invoice_result jsonb;
begin
  created := public.execute_commercial_command(
    'create_sales_order',
    '{"clientId":"52000000-0000-0000-0000-000000000100",
      "number":"PED-520-1","amount":600,"currency":"PEN"}',
    'commercial-order-create-1'
  );
  perform public.execute_commercial_command(
    'review_sales_order',
    jsonb_build_object(
      'orderId', created->>'orderId', 'decision', 'approve',
      'rationale', 'Crédito disponible verificado por administración.'
    ),
    'commercial-order-review-1'
  );
  invoice_result := public.create_invoice(
    '52000000-0000-0000-0000-000000000100',
    'F-COM-1', '2026-06-01', '2026-07-01', 'PEN', 600,
    'commercial-invoice-1'
  );
  perform public.transition_sales_order(
    (created->>'orderId')::uuid, 'fulfill',
    'Pedido convertido en factura comercial verificada.',
    (invoice_result->>'invoiceId')::uuid, 'commercial-order-fulfill-1'
  );
  excess := public.execute_commercial_command(
    'create_sales_order',
    '{"clientId":"52000000-0000-0000-0000-000000000100",
      "number":"PED-520-2","amount":500,"currency":"PEN"}',
    'commercial-order-create-2'
  );
  begin
    perform public.execute_commercial_command(
      'review_sales_order',
      jsonb_build_object(
        'orderId', excess->>'orderId', 'decision', 'approve',
        'rationale', 'Intento que debe exceder el crédito disponible.'
      ),
      'commercial-order-review-2'
    );
  exception when others then observed_state := sqlstate;
  end;
  if observed_state is distinct from 'CCVAL' then
    raise exception 'La aprobación excedente no devolvió CCVAL: %',
      observed_state;
  end if;

  perform public.execute_commercial_command(
    'assign_client_salesperson',
    '{"clientId":"52000000-0000-0000-0000-000000000100",
      "salespersonId":"52000000-0000-0000-0000-000000000002"}',
    'commercial-assignment-1'
  );
  if not exists (
    select 1 from public.clients
    where id = '52000000-0000-0000-0000-000000000100'
      and salesperson_id = '52000000-0000-0000-0000-000000000002'
  ) then raise exception 'La asignación no se persistió.'; end if;

  observed_state := null;
  begin
    perform public.execute_commercial_command(
      'assign_client_salesperson',
      '{"clientId":"52000000-0000-0000-0000-000000000100",
        "salespersonId":"52000000-0000-0000-0000-000000000003"}',
      'commercial-assignment-cross-tenant'
    );
  exception when others then observed_state := sqlstate;
  end;
  if observed_state is distinct from 'CCNFD' then
    raise exception 'La asignación cruzada no devolvió CCNFD: %',
      observed_state;
  end if;

  workspace := public.commercial_workspace_v2();
  if jsonb_array_length(workspace->'orders') <> 2
     or jsonb_array_length(workspace->'audit') < 3 then
    raise exception 'El workspace comercial no devolvió pedidos y auditoría.';
  end if;
  workspace := public.client_activity_page_v2(
    '52000000-0000-0000-0000-000000000100', null, null, 25
  );
  if not exists (
    select 1
    from jsonb_array_elements(workspace->'items') item
    where item->>'kind' = 'commercial_event'
  ) then
    raise exception 'El historial inmutable no devolvió decisiones comerciales.';
  end if;
end
$$;

do $$
declare
  batch jsonb;
  queued jsonb;
begin
  select jsonb_agg(jsonb_build_object(
    'clientId', '52000000-0000-0000-0000-000000000100',
    'number', 'BATCH-' || series,
    'issuedAt', '2026-07-29',
    'dueAt', '2026-08-29',
    'amount', 1
  )) into batch
  from generate_series(1, 250) series;
  queued := public.enqueue_portfolio_import(
    batch, 'PEN', 'cartera-grande.csv', 'commercial-large-import-1'
  );
  if queued->>'status' <> 'queued' then
    raise exception 'La importación grande no quedó en cola.';
  end if;
end
$$;

set local role service_role;
reset role;
update public.portfolio_import_jobs set attempts = 10
where idempotency_key = 'commercial-large-import-1';
set local role service_role;
do $$
declare
  claimed record;
  result jsonb;
begin
  select * into claimed
  from public.claim_portfolio_import_jobs_v2('commercial-worker', 1);
  result := public.process_portfolio_import_chunk_v2(
    claimed.job_id, 'commercial-worker', claimed.lease_generation, 500
  );
  if claimed.job_id is null or result->>'status' <> 'completed' then
    raise exception 'El worker no completó la importación grande.';
  end if;
end
$$;

set local role authenticated;
do $$
declare
  first_document jsonb;
  repeated_document jsonb;
  first_template jsonb;
  repeated_template jsonb;
  workspace jsonb;
  notification_id text;
  privacy_request jsonb;
  observed_state text;
begin
  if (
    select imported_rows from public.portfolio_import_jobs
    where idempotency_key = 'commercial-large-import-1'
  ) <> 250 then
    raise exception 'El progreso final de la importación es incorrecto.';
  end if;
  begin
    perform * from private.portfolio_import_payloads limit 1;
  exception when insufficient_privilege then observed_state := sqlstate;
  end;
  if observed_state is distinct from '42501' then
    raise exception 'Un miembro pudo leer el payload privado.';
  end if;
  privacy_request := public.create_subject_privacy_request(
    'export', '52000000-0000-0000-0000-000000000100',
    'El titular solicita una copia portable de toda su información.',
    'commercial-privacy-export-1'
  );
  perform public.update_privacy_request(
    (privacy_request->>'requestId')::uuid, 'verify_identity'
  );
  first_document := public.request_secure_document(
    '52000000-0000-0000-0000-000000000100', null, 'privacy_export',
    'commercial-document-1'
  );
  repeated_document := public.request_secure_document(
    '52000000-0000-0000-0000-000000000100', null, 'privacy_export',
    'commercial-document-1'
  );
  if first_document->>'documentId' <> repeated_document->>'documentId'
    or (
      select count(*) from public.secure_documents
      where request_key = 'commercial-document-1'
    ) <> 1 then
    raise exception 'La solicitud de documento no fue idempotente.';
  end if;
  first_template := public.save_message_template_draft(
    'recordatorio_comercial', 'es_PE', 'UTILITY',
    'Hola {{cliente}}, revisa la factura {{factura}}.',
    'commercial-template-1'
  );
  repeated_template := public.save_message_template_draft(
    'recordatorio_comercial', 'es_PE', 'UTILITY',
    'Hola {{cliente}}, revisa la factura {{factura}}.',
    'commercial-template-1'
  );
  if first_template->>'templateId' <> repeated_template->>'templateId' then
    raise exception 'El borrador de plantilla no fue idempotente.';
  end if;
  perform public.submit_message_template(
    (first_template->>'templateId')::uuid, 'commercial-template-submit-1'
  );
  workspace := public.commercial_workspace_v2();
  select item->>'id' into notification_id
  from jsonb_array_elements(workspace->'notifications') item limit 1;
  if notification_id is null then
    raise exception 'La bandeja no devolvió la factura vencida.';
  end if;
  perform public.set_workspace_notification_state(
    notification_id, 'dismiss', null
  );
  workspace := public.commercial_workspace_v2();
  if exists (
    select 1 from jsonb_array_elements(workspace->'notifications') item
    where item->>'id' = notification_id
  ) then
    raise exception 'La notificación descartada continuó visible.';
  end if;
end
$$;

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  '52000000-0000-0000-0000-000000000002', true
);
select set_config('request.jwt.claim.aal', 'aal2', true);
do $$
declare
  observed_state text;
begin
  begin
    perform public.request_secure_document(
      '52000000-0000-0000-0000-000000000100', null, 'privacy_export',
      'commercial-document-sales-forbidden'
    );
  exception when others then observed_state := sqlstate;
  end;
  if observed_state is distinct from 'CCFOR' then
    raise exception 'Ventas pudo solicitar una exportación ARCO: %',
      observed_state;
  end if;
  if exists (select 1 from public.secure_documents) then
    raise exception 'Ventas pudo leer una exportación ARCO.';
  end if;
  if exists (select 1 from public.message_template_drafts) then
    raise exception 'Ventas pudo leer borradores administrativos.';
  end if;
end
$$;

set local role service_role;
do $$
declare
  document record;
  template record;
  completion text;
begin
  select * into document
  from public.claim_secure_documents_v2('document-worker-a', 1);
  if document.document_id is null
    or document.payload->>'privacyRequestId' is null then
    raise exception 'La exportación ARCO no incorporó su solicitud verificada.';
  end if;
  completion := public.complete_secure_document_v2(
    document.document_id, 'document-worker-stale',
    document.lease_generation, true, false, 'stale/path.json',
    repeat('a', 64), 100, null
  );
  if completion <> 'lease_lost' then
    raise exception 'Un worker obsoleto finalizó el documento.';
  end if;
  completion := public.complete_secure_document_v2(
    document.document_id, 'document-worker-a',
    document.lease_generation, true, false, 'secure/export.json',
    repeat('a', 64), 100, null
  );
  if completion <> 'ready' then
    raise exception 'El worker propietario no finalizó el documento.';
  end if;

  select * into template
  from public.claim_message_template_submissions_v2('template-worker-a', 1);
  if template.template_id is null then
    raise exception 'La plantilla no fue reclamada.';
  end if;
  if public.complete_message_template_submission_v2(
    template.template_id, 'template-worker-stale',
    template.lease_generation, 'approved', 'provider-1', null, null
  ) then raise exception 'Un worker obsoleto finalizó la plantilla.'; end if;
  if not public.complete_message_template_submission_v2(
    template.template_id, 'template-worker-a',
    template.lease_generation, 'provider_rejected', null,
    'Contenido rechazado por la política del proveedor.', null
  ) then raise exception 'El worker propietario no finalizó la plantilla.'; end if;
end
$$;

reset role;
update public.secure_documents
set expires_at = clock_timestamp() - interval '1 minute'
where request_key = 'commercial-document-1';
set local role service_role;
do $$
declare
  expired record;
begin
  select * into expired
  from public.claim_expired_secure_documents_v2('expiry-worker-a', 1);
  if expired.document_id is null then
    raise exception 'El documento vencido no fue reclamado.';
  end if;
  if public.complete_secure_document_expiry_v2(
    expired.document_id, 'expiry-worker-stale',
    expired.lease_generation, true, null
  ) then raise exception 'Un worker obsoleto eliminó el documento.'; end if;
  if not public.complete_secure_document_expiry_v2(
    expired.document_id, 'expiry-worker-a',
    expired.lease_generation, true, null
  ) then raise exception 'El worker vigente no confirmó la expiración.'; end if;
end
$$;

rollback;
