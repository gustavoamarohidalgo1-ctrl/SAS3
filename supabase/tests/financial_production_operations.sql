\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
  ('54000000-0000-0000-0000-000000000001'),
  ('54000000-0000-0000-0000-000000000002');
insert into public.organizations (id,name,country_code,tax_id,currency,timezone,
  online_payments_enabled,payment_provider_key)
values ('54000000-0000-0000-0000-000000000010','Operación financiera','PE',
  '20540000001','PEN','America/Lima',true,'http-payments-v1');
insert into public.profiles (id,organization_id,full_name,role) values
  ('54000000-0000-0000-0000-000000000001','54000000-0000-0000-0000-000000000010','Tesorería','admin'),
  ('54000000-0000-0000-0000-000000000002','54000000-0000-0000-0000-000000000010','Control dual','owner');
insert into public.clients (id,organization_id,legal_name,tax_id,credit_limit,credit_currency)
values ('54000000-0000-0000-0000-000000000100','54000000-0000-0000-0000-000000000010',
  'Cliente liquidado','20540000002',1000,'PEN');
insert into public.invoices (id,organization_id,client_id,number,issued_at,due_at,currency,
  original_amount,outstanding_amount)
values ('54000000-0000-0000-0000-000000001001','54000000-0000-0000-0000-000000000010',
  '54000000-0000-0000-0000-000000000100','OPS-1',current_date,current_date+30,'PEN',100,100);
insert into public.payments (id,organization_id,invoice_id,idempotency_key,currency,amount,
  paid_at,method,reference,created_by)
values ('54000000-0000-0000-0000-000000002001','54000000-0000-0000-0000-000000000010',
  '54000000-0000-0000-0000-000000001001','ops-payment-1','PEN',100,clock_timestamp(),
  'transfer','OPS-PAID','54000000-0000-0000-0000-000000000001');
insert into public.payment_intents (id,organization_id,invoice_id,provider_key,provider_intent_id,
  idempotency_key,amount,currency,status,expires_at)
values ('54000000-0000-0000-0000-000000003001','54000000-0000-0000-0000-000000000010',
  '54000000-0000-0000-0000-000000001001','http-payments-v1','provider-intent-ops-1',
  'ops-intent-command',100,'PEN','paid',clock_timestamp()+interval '1 day');

select set_config('request.jwt.claim.role','service_role',true);
select public.ingest_payment_settlement('54000000-0000-0000-0000-000000000010',
  jsonb_build_object('providerKey','http-payments-v1','settlementId','provider-settlement-1',
    'currency','PEN','grossAmount',100,'feeAmount',3,'taxAmount',1,'netAmount',96,
    'settledAt',clock_timestamp(),'lines',jsonb_build_array(jsonb_build_object(
      'transactionId','provider-transaction-1','providerIntentId','provider-intent-ops-1',
      'grossAmount',100,'feeAmount',3,'taxAmount',1,'netAmount',96,'currency','PEN'))));

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','54000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claim.aal','aal2',true);
select public.reconcile_payment_settlement((select id from public.payment_settlements
  where provider_settlement_id='provider-settlement-1'));
select public.request_payment_refund('54000000-0000-0000-0000-000000002001',60,
  'Devolución parcial sustentada por diferencia contractual');
do $$ begin
  begin
    perform public.request_payment_refund('54000000-0000-0000-0000-000000002001',41,
      'Segundo intento que excedería el cobro confirmado');
    raise exception 'Se permitió devolver más que el pago.';
  exception when others then
    if sqlerrm='Se permitió devolver más que el pago.' then raise; end if;
  end;
end $$;
select public.configure_financial_policy(jsonb_build_object('name','Límite de exportación',
  'operation','export','role','admin','currency','PEN','amountLimit',500,
  'allowedWeekdays',jsonb_build_array(0,1,2,3,4,5,6),'startsAt','00:00','endsAt','23:59'));
select public.register_financial_authenticator('supabase-webauthn',
  repeat('a',64),'Llave física de tesorería');
select public.configure_organization_key_version('financial_evidence','kms://org/key/1',1);
select public.configure_erp_account_mapping('download','6100','GASTOS-PASARELA');

reset role;
select set_config('request.jwt.claim.role','service_role',true);
select public.record_financial_session_risk('54000000-0000-0000-0000-000000000010',
  '54000000-0000-0000-0000-000000000001',repeat('b',64),18,'allow',array['known-device']);
select public.record_provider_secret_rotation('54000000-0000-0000-0000-000000000010',
  'http-payments-v1','version-2','version-1',clock_timestamp()+interval '1 hour','overlap');
select public.store_provider_payment_method_token('54000000-0000-0000-0000-000000000010',
  '54000000-0000-0000-0000-000000000100','http-payments-v1','provider-reference-1',
  'Visa terminada 4242',current_date+365);
select public.record_payment_provider_outcome('54000000-0000-0000-0000-000000000010',
  'http-payments-v1',false,'timeout');
select public.record_payment_provider_outcome('54000000-0000-0000-0000-000000000010',
  'http-payments-v1',false,'timeout');
select public.record_payment_provider_outcome('54000000-0000-0000-0000-000000000010',
  'http-payments-v1',false,'timeout');
do $$ begin
  if (select state from public.provider_circuit_breakers where
      organization_id='54000000-0000-0000-0000-000000000010')<>'open' then
    raise exception 'El circuit breaker no abrió tras tres fallos.'; end if;
end $$;
select public.record_payment_provider_outcome('54000000-0000-0000-0000-000000000010',
  'http-payments-v1',true,null);

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','54000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claim.aal','aal2',true);
select public.close_accounting_period((select id from public.accounting_periods where
  organization_id='54000000-0000-0000-0000-000000000010' and status='open'),
  'Cierre validado por la prueba de producción financiera');
select public.request_financial_export((select id from public.accounting_periods where
  organization_id='54000000-0000-0000-0000-000000000010' and status='closed'),'download');
select public.request_financial_evidence_export((select id from public.accounting_periods where
  organization_id='54000000-0000-0000-0000-000000000010' and status='closed'));

do $$ declare console jsonb; explanation jsonb; begin
  console:=public.financial_operations_console();
  if jsonb_array_length(console->'settlements')<>1
     or console->'settlements'->0->>'status'<>'reconciled'
     or jsonb_array_length(console->'periods')=0 then
    raise exception 'La consola financiera no refleja el estado autoritativo: %',console; end if;
  explanation:=public.explain_financial_block('export',501,'PEN');
  if (explanation->>'allowed')::boolean or explanation->>'policyName'<>'Límite de exportación' then
    raise exception 'La política no explicó el bloqueo: %',explanation; end if;
  if (select sum(case when direction='debit' then amount else -amount end)
      from public.ledger_entries where organization_id='54000000-0000-0000-0000-000000000010')<>0 then
    raise exception 'Los ajustes de comisión/impuesto rompieron la partida doble.'; end if;
end $$;

reset role;
select set_config('request.jwt.claim.role','service_role',true);
do $$ declare claimed jsonb; job_id uuid; evidence_claimed jsonb; evidence_id uuid; begin
  claimed:=public.claim_financial_export_jobs(10);
  if jsonb_array_length(claimed)<>1 then raise exception 'No se reclamó la exportación.'; end if;
  job_id:=(claimed->0->>'id')::uuid;
  perform public.complete_financial_export_job(job_id,'fecha,cuenta','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',null);
  if (select status from public.financial_export_jobs where id=job_id)<>'completed' then
    raise exception 'La exportación no se completó.'; end if;
  evidence_claimed:=public.claim_financial_evidence_exports(5);
  if jsonb_array_length(evidence_claimed)<>1 then raise exception 'No se reclamó la evidencia.'; end if;
  evidence_id:=(evidence_claimed->0->>'id')::uuid;
  perform public.complete_financial_evidence_export(evidence_id,'{"schemaVersion":1}',
    repeat('c',64),'kms-signature-test',null);
  if (select status from public.financial_evidence_exports where id=evidence_id)<>'completed' then
    raise exception 'La evidencia firmada no se completó.'; end if;
end $$;

rollback;
