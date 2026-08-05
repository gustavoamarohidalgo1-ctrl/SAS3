\set ON_ERROR_STOP on
begin;

insert into auth.users(id) values ('57000000-0000-0000-0000-000000000001'),('57000000-0000-0000-0000-000000000002'),('57000000-0000-0000-0000-000000000003');
insert into public.organizations(id,name,country_code,tax_id,currency,timezone) values
  ('57000000-0000-0000-0000-000000000010','Expansión estratégica','PE','20570000001','PEN','America/Lima'),
  ('57000000-0000-0000-0000-000000000020','Organización aislada','PE','20570000099','PEN','America/Lima');
insert into public.profiles(id,organization_id,full_name,role) values
  ('57000000-0000-0000-0000-000000000001','57000000-0000-0000-0000-000000000010','Administración estratégica','admin'),
  ('57000000-0000-0000-0000-000000000002','57000000-0000-0000-0000-000000000010','Aprobación separada','owner'),
  ('57000000-0000-0000-0000-000000000003','57000000-0000-0000-0000-000000000020','Tenant externo','owner');
insert into public.clients(id,organization_id,legal_name,tax_id,email,phone,credit_limit,credit_currency) values
  ('57000000-0000-0000-0000-000000000100','57000000-0000-0000-0000-000000000010','Cliente estratégico A','20570000002','shared@example.test','+51 999 111 222',5000,'PEN'),
  ('57000000-0000-0000-0000-000000000101','57000000-0000-0000-0000-000000000010','Cliente estratégico B','20570000003','SHARED@example.test','999111222',4000,'PEN'),
  ('57000000-0000-0000-0000-000000000200','57000000-0000-0000-0000-000000000020','Cliente externo','20570000098','external@example.test',null,1000,'PEN');
insert into public.invoices(id,organization_id,client_id,number,issued_at,due_at,currency,original_amount,outstanding_amount) values
  ('57000000-0000-0000-0000-000000001001','57000000-0000-0000-0000-000000000010','57000000-0000-0000-0000-000000000100','STR-1',current_date-50,current_date-20,'PEN',1200,1200);

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','57000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claim.aal','aal2',true);

select public.configure_strategic_capability('case','{"clientId":"57000000-0000-0000-0000-000000000100","caseType":"promise_risk","title":"Promesa de alto riesgo","riskScore":80,"participants":[],"evidenceLinks":[],"slaDueAt":"2026-08-05T12:00:00Z"}');
select public.configure_strategic_capability('relationship',jsonb_build_object('fromType','client','fromKeyHash',repeat('a',64),'toType','company','toKeyHash',repeat('b',64),'relationType','represents','confidence',0.85,'sourceReferences',jsonb_build_array('workspace-client')));
select public.configure_strategic_capability('communication_connector','{"connectorType":"voice","providerKey":"voice-sandbox","providerReference":"provider://voice/sandbox","credentialReference":"vault://voice-managed","capabilities":["transcript","multilingual_quality"]}');
select public.configure_strategic_capability('communication_connector','{"connectorType":"email","providerKey":"email-sandbox","providerReference":"provider://email/sandbox","credentialReference":"vault://email-managed","capabilities":["thread_ingestion","payment_qr"]}');
select public.configure_strategic_capability('communication_connector','{"connectorType":"calendar","providerKey":"calendar-sandbox","providerReference":"provider://calendar/sandbox","credentialReference":"vault://calendar-managed","capabilities":["commitment_sync"]}');
select public.configure_strategic_capability('accessibility','{"mode":"aaa","fontScale":115,"highContrast":true,"reducedMotion":true,"enhancedFocus":true,"dyslexiaFriendly":false,"screenReaderOptimization":true}');

select public.configure_strategic_capability('workforce_plan',jsonb_build_object('planType',kind,'name',kind||' mensual','segmentKey','portfolio','from',current_date,'to',current_date+30,'configuration',jsonb_build_object('workloadAware',true,'objectiveMinutes',240)))
from unnest(array['capacity','shift','routing','service_objective']) kind;
select public.configure_strategic_capability('product_record',jsonb_build_object('recordType',kind,'recordKey',kind||'-test','configuration',jsonb_build_object('evidenceRequired',true,'businessMetrics',jsonb_build_array('recovery_rate')),'status','draft'))
from unnest(array['feature_usage','feedback','country_config','maintenance','tenant_migration','chaos','release_comparison']) kind;

select public.request_strategic_operation('field_visit','{"clientId":"57000000-0000-0000-0000-000000000100","scheduledAt":"2026-08-05T15:00:00Z"}','strategic-visit-0001');
select public.request_strategic_operation('financial_strategy',jsonb_build_object('recordType',kind,'entityType','client','entityId','57000000-0000-0000-0000-000000000100','amount',1000,'currency','PEN','configuration',jsonb_build_object('source','controlled-test'),'effectiveFrom','2026-08-03T12:00:00Z','effectiveTo','2026-09-03T12:00:00Z'),'strategic-finance-'||kind)
from unnest(array['treasury_exposure','receivable_offset','guarantee','charge_policy','credit_limit_review','balance_confirmation','three_way_match']) kind;
select public.request_strategic_operation('policy_simulation',jsonb_build_object('policyType','collection','policyKey','collection-test','configuration',jsonb_build_object('maxContacts',4),'from',current_date-60,'to',current_date),'strategic-simulation-0001');
select public.request_strategic_operation('privacy_security',jsonb_build_object('controlType',kind,'targetType','portfolio','targetReference','current','configuration',jsonb_build_object('leastPrivilege',true),'expiresAt','2026-09-03T12:00:00Z'),'strategic-privacy-'||kind)
from unnest(array['legal_hold','ediscovery','tokenization','dynamic_masking','high_volume_access']) kind;
select public.request_strategic_operation('security_operation',jsonb_build_object('recordType',kind,'severity','high','title',kind||' review','details',jsonb_build_object('evidenceRequired',true)),'strategic-security-'||kind)
from unnest(array['exfiltration_signal','vulnerability','incident_room','policy_validation']) kind;

do $$ declare first_id uuid; replay_id uuid; begin
  first_id:=public.request_strategic_operation('field_visit','{"clientId":"57000000-0000-0000-0000-000000000101","scheduledAt":"2026-08-06T15:00:00Z"}','strategic-replay-0001');
  replay_id:=public.request_strategic_operation('field_visit','{"clientId":"57000000-0000-0000-0000-000000000101","scheduledAt":"2026-08-06T15:00:00Z"}','strategic-replay-0001');
  if first_id<>replay_id then raise exception 'La repetición idempotente creó otra operación.'; end if;
  begin
    perform public.request_strategic_operation('field_visit','{"clientId":"57000000-0000-0000-0000-000000000100","scheduledAt":"2026-08-07T15:00:00Z"}','strategic-replay-0001');
    raise exception 'Se aceptó una reutilización incompatible de la clave.';
  exception when others then
    if sqlerrm not like 'La clave de idempotencia%' then raise; end if;
  end;
end $$;

select set_config('request.jwt.claim.sub','57000000-0000-0000-0000-000000000002',true);
select public.decide_strategic_request('financial',id,'approve') from public.financial_strategy_records where status='pending';
select public.decide_strategic_request('privacy_security',id,'approve') from public.privacy_security_controls where status='pending';

reset role;
select set_config('request.jwt.claim.role','service_role',true);
select public.record_strategic_evidence('57000000-0000-0000-0000-000000000010','communication',jsonb_build_object('clientId','57000000-0000-0000-0000-000000000100','caseId',(select id from public.strategic_case_files limit 1),'artifactType','call_transcript','providerReference','voice-event-1','redactedSummary','Conversación en español revisada; no contiene datos secretos.','objectReference','evidence://voice-event-1','artifactSha256',repeat('c',64),'consentReference','consent://voice-1','status','review','occurredAt','2026-08-03T12:00:00Z'));
select public.record_strategic_evidence('57000000-0000-0000-0000-000000000010','communication_quality',jsonb_build_object('artifactId',(select id from public.communication_artifacts limit 1),'clarityScore',91,'toneScore',88,'complianceScore',96,'findings',jsonb_build_array('Revisión humana requerida antes de reutilizar.'),'humanReviewRequired',true,'modelVersion','quality-test-v1'));
select public.record_strategic_evidence('57000000-0000-0000-0000-000000000010','intelligence',jsonb_build_object('recordType',kind,'entityType','portfolio','entityReference',kind||'-test','payload',jsonb_build_object('sources',jsonb_build_array('authoritative-test'),'humanReviewRequired',true),'qualityScore',0.9,'status','review','source','controlled-test'))
from unnest(array['lineage','freshness','model_quality','natural_language_query']) kind;
select public.record_strategic_evidence('57000000-0000-0000-0000-000000000010','product_evidence',jsonb_build_object('recordId',(select id from public.product_evolution_records where record_type='chaos'),'status','completed','evidenceReference','evidence://chaos-test','evidenceSha256',repeat('d',64)));
select public.run_strategic_expansion_automation(20);
select public.run_strategic_expansion_automation(20);

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','57000000-0000-0000-0000-000000000001',true);
select set_config('request.jwt.claim.aal','aal2',true);
do $$ declare console jsonb; begin
  console:=public.strategic_expansion_console();
  if jsonb_array_length(console->'cases')<>1 or jsonb_array_length(console->'relationships')<>1
    or jsonb_array_length(console->'visits')<>2 or jsonb_array_length(console->'connectors')<>3
    or jsonb_array_length(console->'communications')<>1 or jsonb_array_length(console->'financial')<>7
    or jsonb_array_length(console->'simulations')<>1 or jsonb_array_length(console->'privacyControls')<>5
    or jsonb_array_length(console->'securityOperations')<>4 or jsonb_array_length(console->'workforcePlans')<>4
    or jsonb_array_length(console->'productRecords')<>7 or jsonb_array_length(console->'intelligence')<6 then
    raise exception 'La consola estratégica está incompleta: %',console; end if;
  if console->'accessibility'->>'mode'<>'aaa' or (console->'accessibility'->>'highContrast')::boolean is not true then raise exception 'El perfil AAA no fue persistido.'; end if;
  if exists(select 1 from public.financial_strategy_records where status<>'approved' or approved_by=requested_by) then raise exception 'La aprobación financiera separada falló.'; end if;
  if exists(select 1 from public.privacy_security_controls where status<>'approved' or approved_by=requested_by) then raise exception 'La aprobación de privacidad separada falló.'; end if;
  if (select status from public.policy_simulation_runs limit 1)<>'completed' or (select (metrics->>'causal')::boolean from public.policy_simulation_runs limit 1) is not false then raise exception 'La simulación no preservó la distinción causal.'; end if;
  if (select count(*) from public.data_intelligence_records where record_type='entity_resolution')<>1 then raise exception 'La resolución idempotente de duplicados no detectó el correo compartido.'; end if;
  if (select count(*) from public.data_intelligence_records where record_type='executive_narrative')<>1 or not exists(select 1 from public.data_intelligence_records where record_type='executive_narrative' and payload ? 'sources') then raise exception 'La narrativa ejecutiva no conserva fuentes.'; end if;
end $$;

select set_config('request.jwt.claim.sub','57000000-0000-0000-0000-000000000003',true);
do $$ begin
  if jsonb_array_length(public.strategic_expansion_console()->'cases')<>0 then raise exception 'RLS filtró incorrectamente la organización.'; end if;
end $$;

rollback;
