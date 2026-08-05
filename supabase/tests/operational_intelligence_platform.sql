\set ON_ERROR_STOP on
begin;

insert into auth.users (id) values
  ('55000000-0000-0000-0000-000000000001'),
  ('55000000-0000-0000-0000-000000000002');
insert into public.organizations (id,name,country_code,tax_id,currency,timezone)
values ('55000000-0000-0000-0000-000000000010','Plataforma operativa','PE',
  '20550000001','PEN','America/Lima');
insert into public.profiles (id,organization_id,full_name,role) values
  ('55000000-0000-0000-0000-000000000001','55000000-0000-0000-0000-000000000010','Operaciones','admin'),
  ('55000000-0000-0000-0000-000000000002','55000000-0000-0000-0000-000000000010','Control separado','owner');
insert into public.clients (id,organization_id,legal_name,tax_id,credit_limit,credit_currency)
values ('55000000-0000-0000-0000-000000000100','55000000-0000-0000-0000-000000000010',
  'Cliente plataforma','20550000002',2000,'PEN');
insert into public.invoices (id,organization_id,client_id,number,issued_at,due_at,currency,
  original_amount,outstanding_amount)
values ('55000000-0000-0000-0000-000000001001','55000000-0000-0000-0000-000000000010',
  '55000000-0000-0000-0000-000000000100','HUB-1',current_date-30,current_date-5,'PEN',600,600);
insert into public.collection_tasks (id,organization_id,invoice_id,title,priority,due_at)
values ('55000000-0000-0000-0000-000000002001','55000000-0000-0000-0000-000000000010',
  '55000000-0000-0000-0000-000000001001','Contactar cliente con mora','high',clock_timestamp()-interval '1 hour');

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','55000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claim.aal','aal2',true);

select public.save_workspace_view('Prioridades','operations',
  '{"priority":["critical","high"]}'::jsonb,true);
select public.complete_operational_work_item(
  (select id from public.operational_work_items where source_key='55000000-0000-0000-0000-000000002001'),
  'Contacto completado con resultado verificable',1);
select public.request_collection_strategy_backtest('Estrategia histórica',
  '{"segment":"overdue","daysOverdue":15}'::jsonb,current_date-60,current_date);
select public.create_collection_strategy_experiment('Experimento temprano',
  'El contacto temprano incrementa recuperación sin elevar reclamos',
  '[{"key":"control","label":"Control","treatment":"actual"},{"key":"early","label":"Temprano","treatment":"recordatorio"}]'::jsonb,
  'recovered_amount',10::smallint,clock_timestamp(),clock_timestamp()+interval '30 days');
select public.register_trusted_device(repeat('a',64),'webauthn-provider-reference',
  'Llave de operaciones');
select public.request_just_in_time_access('incidents.manage',
  'Atención temporal de un incidente crítico documentado',30);
select public.submit_integration_approval('ERP sandbox','erp','sandbox',
  array['reports:receive','financial:export']);
select public.configure_retention_policy(
  '{"clients":2555,"messages":730,"audit":2555,"financial":3650}'::jsonb,
  'Obligaciones contractuales y tributarias con derechos del titular');
select public.schedule_operational_report('Reporte semanal','collections','weekly','vault://erp/sandbox');
select public.configure_feature_flag_lifecycle('strategy_candidate',
  'Recuperación incremental sin aumento de reclamos',clock_timestamp()+interval '30 days');
select public.configure_notification_preferences(array['in_app','email'],
  array['overdue_invoice','broken_promise'],'20:00','08:00','America/Lima');
select public.register_push_subscription_reference('push-provider-reference',repeat('b',64),'Navegador de pruebas');
select public.configure_fiscal_calendar('Fiscal principal',1::smallint,10::smallint);
select public.renew_presence_lease('operations','invoice','55000000-0000-0000-0000-000000001001');

select set_config('request.jwt.claim.sub','55000000-0000-0000-0000-000000000002',true);
select public.decide_just_in_time_access(
  (select id from public.just_in_time_access_requests limit 1),'approve','Incidencia validada');
select public.decide_integration_approval(
  (select id from public.integration_approval_requests limit 1),'approve',
  'Contrato y seguridad validados','vault://erp/sandbox');

reset role;
select set_config('request.jwt.claim.role','service_role',true);
insert into public.payment_links (id,organization_id,client_id,token_hash,expires_at)
values ('55000000-0000-0000-0000-000000003001','55000000-0000-0000-0000-000000000010',
  '55000000-0000-0000-0000-000000000100',repeat('c',64),clock_timestamp()+interval '1 day');
insert into public.portal_sessions (organization_id,client_id,payment_link_id,session_hash,expires_at)
values ('55000000-0000-0000-0000-000000000010','55000000-0000-0000-0000-000000000100',
  '55000000-0000-0000-0000-000000003001',encode(digest(repeat('p',64),'sha256'),'hex'),
  clock_timestamp()+interval '30 minutes');
select public.submit_portal_payment_plan(repeat('p',64),
  array['55000000-0000-0000-0000-000000001001']::uuid[],3::smallint,current_date+7,
  'Propuesta del cliente','portal-plan-command-001');
select public.submit_portal_evidence(repeat('p',64),
  '55000000-0000-0000-0000-000000001001','payment_receipt',
  'customer-evidence/receipt-1.pdf',repeat('d',64));
select public.register_collection_model_version('55000000-0000-0000-0000-000000000010',
  'collection-priority',1,'champion','{"features":["daysOverdue","balance"]}'::jsonb,
  'models://collection-priority/1',repeat('e',64),'55000000-0000-0000-0000-000000000001');
select public.record_collection_model_monitoring('55000000-0000-0000-0000-000000000010',
  (select id from public.collection_model_versions limit 1),clock_timestamp()-interval '1 day',
  clock_timestamp(),500,0.72,0.12,'{"falsePositiveRate":0.08}'::jsonb);
select public.record_production_validation('55000000-0000-0000-0000-000000000010',
  'restore','staging','passed','release-test','https://evidence.example/restore',repeat('f',64),
  '{"rtoSeconds":120}'::jsonb,clock_timestamp()-interval '5 minutes',clock_timestamp());
update public.scheduled_operational_reports set next_run_at=clock_timestamp()-interval '1 minute';
select public.run_platform_automation(20);

do $$ declare jobs record; begin
  if (select status from public.collection_strategy_backtests limit 1)<>'completed' then
    raise exception 'El backtest no fue materializado.'; end if;
  if (select count(*) from public.integration_delivery_jobs)<>1 then
    raise exception 'El reporte no generó una entrega idempotente.'; end if;
  select * into jobs from public.claim_integration_delivery_jobs(10);
  perform public.complete_integration_delivery_job(jobs.id,true,202,null);
  if (select status from public.integration_delivery_jobs where id=jobs.id)<>'delivered' then
    raise exception 'La entrega no quedó confirmada.'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','55000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claim.aal','aal2',true);
do $$ declare console jsonb; begin
  console:=public.operational_improvement_console();
  if jsonb_array_length(console->'backtests')<>1
     or jsonb_array_length(console->'experiments')<>1
     or jsonb_array_length(console->'integrations')<>1
     or jsonb_array_length(console->'portalPlans')<>1
     or jsonb_array_length(console->'validations')<>1 then
    raise exception 'La consola no refleja la autoridad completa: %',console; end if;
  if (select count(*) from public.operational_work_items where organization_id=public.current_organization_id())<1 then
    raise exception 'La bandeja unificada no recibió la tarea existente.'; end if;
end $$;

rollback;
