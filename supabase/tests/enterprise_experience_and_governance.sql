\set ON_ERROR_STOP on
begin;

insert into auth.users(id) values ('56000000-0000-0000-0000-000000000001'),('56000000-0000-0000-0000-000000000002');
insert into public.organizations(id,name,country_code,tax_id,currency,timezone) values
  ('56000000-0000-0000-0000-000000000010','Gobierno empresarial','PE','20560000001','PEN','America/Lima');
insert into public.profiles(id,organization_id,full_name,role) values
  ('56000000-0000-0000-0000-000000000001','56000000-0000-0000-0000-000000000010','Administración','admin'),
  ('56000000-0000-0000-0000-000000000002','56000000-0000-0000-0000-000000000010','Aprobación separada','owner');
insert into public.clients(id,organization_id,legal_name,tax_id,credit_limit,credit_currency) values
  ('56000000-0000-0000-0000-000000000100','56000000-0000-0000-0000-000000000010','Cliente empresarial','20560000002',5000,'PEN');
insert into public.invoices(id,organization_id,client_id,number,issued_at,due_at,currency,original_amount,outstanding_amount)
values ('56000000-0000-0000-0000-000000001001','56000000-0000-0000-0000-000000000010',
  '56000000-0000-0000-0000-000000000100','ENT-1',current_date-40,current_date-10,'PEN',1000,1000);

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','56000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claim.aal','aal2',true);

select public.configure_enterprise_capability('role_workspace','{"role":"collector","capabilities":["portfolio","clients","operations"],"defaultCapability":"portfolio","layout":{"density":"compact"}}');
select public.configure_enterprise_capability('contact_guardrails','{"maxContacts":4,"cooldownHours":48,"quietStart":"20:00","quietEnd":"08:00","respectDisputes":true,"respectVulnerability":true,"learnPreferredChannel":true}');
select public.configure_enterprise_capability('identity_connection','{"providerType":"oidc","providerReference":"identity-provider-reference","verifiedDomains":["example.test"],"provisioningMode":"scim"}');
select public.configure_enterprise_capability('conditional_access','{"name":"Finanzas confiables","allowedCountries":["PE"],"deniedCountries":[],"minimumDeviceTrust":"financial","requireAal2":true,"riskThreshold":35,"status":"monitor"}');
select public.configure_enterprise_capability('data_classification','{"name":"Datos financieros","entityTypes":["invoice","payment"],"classification":"restricted","detectionRules":{"fields":["taxId"]},"handlingRules":{"watermarkExports":true},"status":"enforce"}');
select public.configure_enterprise_capability('extension','{"key":"erp-sandbox","version":"1.0.0","manifestReference":"registry://erp-sandbox/1.0.0","manifestSha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","permissions":["reports:read"]}');
select public.configure_enterprise_capability('webhook','{"name":"ERP eventos","credentialReference":"vault://erp-webhook","endpointReference":"endpoint://erp-webhook","eventTypes":["payment.registered.v1"],"signingKeyReference":"kms://webhook-signing"}');
select public.configure_enterprise_capability('metric','{"key":"recovery_cost_ratio","name":"Costo de recuperación","definition":"Costo verificable dividido entre el importe recuperado.","formula":"channel_cost / recovered_amount","grain":"week","dimensions":["channel","strategy"]}');

select public.request_enterprise_operation('bulk','{"operationType":"schedule_contact","targetType":"invoice","filter":{"status":"pending","overdueOnly":true}}','enterprise-bulk-0001');
select public.transition_bulk_operation((select id from public.governed_bulk_operations limit 1),'submit');
select public.request_enterprise_operation('unidentified_payment','{"externalReference":"BANK-UNKNOWN-1","amount":250,"currency":"PEN","receivedAt":"2026-08-03T12:00:00Z","source":"bank"}','enterprise-payment-0001');
select public.request_enterprise_operation('financial_adjustment','{"adjustmentType":"credit_note","entityType":"invoice","entityId":"56000000-0000-0000-0000-000000001001","amount":100,"currency":"PEN","reason":"Nota de crédito pendiente de validación tributaria."}','enterprise-adjustment-0001');
select public.request_enterprise_operation('protected_export','{"exportType":"portfolio","filters":{"status":"overdue"},"classification":"restricted"}','enterprise-export-0001');
select public.request_enterprise_operation('cold_storage','{"dataClass":"audit","from":"2020-01-01","to":"2020-12-31","reason":"Archivado reglamentario con restauración selectiva."}','enterprise-archive-0001');
select public.request_enterprise_operation('synthetic_journey','{"journeyKey":"reconciliation","environment":"staging","releaseId":"release-enterprise-test"}','enterprise-journey-0001');

select set_config('request.jwt.claim.sub','56000000-0000-0000-0000-000000000002',true);
select public.transition_bulk_operation((select id from public.governed_bulk_operations limit 1),'approve');
select public.decide_enterprise_request('financial_adjustment',(select id from public.financial_adjustment_requests limit 1),'approve');
select public.decide_enterprise_request('protected_export',(select id from public.protected_export_requests limit 1),'approve');
select public.decide_enterprise_request('cold_storage',(select id from public.cold_storage_batches limit 1),'approve');

reset role;
select set_config('request.jwt.claim.role','service_role',true);
insert into public.payment_links(id,organization_id,client_id,token_hash,expires_at) values
  ('56000000-0000-0000-0000-000000003001','56000000-0000-0000-0000-000000000010',
   '56000000-0000-0000-0000-000000000100',repeat('c',64),clock_timestamp()+interval '1 day');
insert into public.portal_sessions(organization_id,client_id,payment_link_id,session_hash,expires_at) values
  ('56000000-0000-0000-0000-000000000010','56000000-0000-0000-0000-000000000100',
   '56000000-0000-0000-0000-000000003001',encode(digest(repeat('q',64),'sha256'),'hex'),clock_timestamp()+interval '30 minutes');
select public.submit_portal_experience_feedback(repeat('q',64),'portal-feedback-0001',4::smallint,array['payment_clarity'],'Proceso claro.');
select public.record_enterprise_evidence('56000000-0000-0000-0000-000000000010','provisioning',jsonb_build_object(
  'connectionId',(select id from public.enterprise_identity_connections limit 1),'externalEventId','scim-event-1','operation','create',
  'subjectHash',repeat('d',64),'status','applied','detail',jsonb_build_object('groups',1)));
select public.record_enterprise_evidence('56000000-0000-0000-0000-000000000010','session','{"profileId":"56000000-0000-0000-0000-000000000001","providerSessionReference":"session-provider-reference","deviceHash":"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee","countryCode":"PE","riskScore":10,"status":"active"}');
select public.record_enterprise_evidence('56000000-0000-0000-0000-000000000010','cost','{"from":"2026-08-01","to":"2026-08-03","currency":"PEN","costCategories":{"messaging":25},"usageMetrics":{"messages":100},"source":"provider-metering"}');
select public.record_enterprise_evidence('56000000-0000-0000-0000-000000000010','intelligence','{"snapshotOn":"2026-08-03","analysisType":"fairness","segmentKey":"channel","sampleSize":25,"metrics":{"contactRateGap":0.02},"suppressed":false,"explanation":"Comparación con muestra suficiente.","modelVersion":"fairness-v1"}');
select public.record_enterprise_evidence('56000000-0000-0000-0000-000000000010','explanation','{"decisionType":"next_best_action","entityType":"invoice","entityId":"56000000-0000-0000-0000-000000001001","recommendation":"Revisión humana antes de contactar.","evidence":[{"field":"daysOverdue","value":10}],"policyReferences":["contact-guardrails"],"modelVersion":"rules-v1","confidence":0.8,"humanReviewRequired":true}');
select public.run_enterprise_evolution_automation(20);
update public.governed_bulk_operations set status='applied',applied_at=clock_timestamp()
  where organization_id='56000000-0000-0000-0000-000000000010';

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','56000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claim.aal','aal2',true);
select public.transition_bulk_operation((select id from public.governed_bulk_operations limit 1),'undo');

do $$ declare console jsonb; begin
  console:=public.enterprise_evolution_console();
  if jsonb_array_length(console->'roleWorkspaces')<>1 or jsonb_array_length(console->'bulkOperations')<>1
    or jsonb_array_length(console->'unidentifiedPayments')<>1 or jsonb_array_length(console->'adjustments')<>1
    or jsonb_array_length(console->'identityConnections')<>1 or jsonb_array_length(console->'accessPolicies')<>1
    or jsonb_array_length(console->'exports')<>1 or jsonb_array_length(console->'extensions')<>1
    or jsonb_array_length(console->'webhooks')<>1 or jsonb_array_length(console->'metrics')<>1
    or jsonb_array_length(console->'journeys')<>1 or jsonb_array_length(console->'intelligence')<1 then
    raise exception 'La consola empresarial está incompleta: %',console; end if;
  if console->'contactGuardrails' is null then raise exception 'Faltan las guardas de contacto.'; end if;
  if (select status from public.governed_bulk_operations limit 1)<>'undone' then raise exception 'La reversión acotada no funcionó.'; end if;
  if (select status from public.synthetic_journey_runs limit 1)<>'passed' then raise exception 'El recorrido sintético no fue procesado.'; end if;
  if (select preview_count from public.governed_bulk_operations limit 1)<>1 then raise exception 'La vista previa masiva no reflejó la cartera.'; end if;
  if (select watermark from public.protected_export_requests limit 1) not like 'CobraClaro%' then raise exception 'La exportación no contiene marca de agua.'; end if;
  if (select count(*) from public.customer_experience_feedback)<>1 then raise exception 'El portal no registró feedback.'; end if;
  if (select count(*) from public.identity_provisioning_events)<>1 or (select count(*) from public.enterprise_session_references)<>1
    or (select count(*) from public.tenant_cost_snapshots)<>1 or (select count(*) from public.automation_decision_explanations)<>1 then
    raise exception 'La evidencia empresarial no fue persistida.'; end if;
  if (select status from public.financial_adjustment_requests limit 1)<>'approved' then raise exception 'El ajuste no fue aprobado por actor separado.'; end if;
end $$;

rollback;
