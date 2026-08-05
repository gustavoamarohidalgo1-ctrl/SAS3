\set ON_ERROR_STOP on
begin;

insert into auth.users(id) values ('58000000-0000-0000-0000-000000000001'),('58000000-0000-0000-0000-000000000002'),('58000000-0000-0000-0000-000000000003');
insert into public.organizations(id,name,country_code,tax_id,currency,timezone) values
 ('58000000-0000-0000-0000-000000000010','Próxima evolución','PE','20580000001','PEN','America/Lima'),
 ('58000000-0000-0000-0000-000000000020','Tenant aislado','PE','20580000099','PEN','America/Lima');
insert into public.profiles(id,organization_id,full_name,role) values
 ('58000000-0000-0000-0000-000000000001','58000000-0000-0000-0000-000000000010','Solicitante','admin'),
 ('58000000-0000-0000-0000-000000000002','58000000-0000-0000-0000-000000000010','Aprobación separada','owner'),
 ('58000000-0000-0000-0000-000000000003','58000000-0000-0000-0000-000000000020','Tenant externo','owner');
insert into public.clients(id,organization_id,legal_name,tax_id,email,credit_limit,credit_currency) values
 ('58000000-0000-0000-0000-000000000100','58000000-0000-0000-0000-000000000010','Cliente con mora','20580000002','client@example.test',5000,'PEN'),
 ('58000000-0000-0000-0000-000000000101','58000000-0000-0000-0000-000000000010','Cliente sin canal','20580000003',null,1000,'PEN');
insert into public.invoices(id,organization_id,client_id,number,issued_at,due_at,currency,original_amount,outstanding_amount) values
 ('58000000-0000-0000-0000-000000001001','58000000-0000-0000-0000-000000000010','58000000-0000-0000-0000-000000000100','NEXT-1',current_date-60,current_date-30,'PEN',2000,2000);
insert into public.strategic_case_files(id,organization_id,client_id,case_type,title,risk_score,assigned_to,sla_due_at,created_by) values
 ('58000000-0000-0000-0000-000000002001','58000000-0000-0000-0000-000000000010','58000000-0000-0000-0000-000000000100','promise_risk','Promesa crítica',85,'58000000-0000-0000-0000-000000000001',clock_timestamp()-interval '1 day','58000000-0000-0000-0000-000000000001');
insert into public.security_operations_records(id,organization_id,record_type,severity,title,details,assigned_to) values
 ('58000000-0000-0000-0000-000000003001','58000000-0000-0000-0000-000000000010','incident_room','critical','Incidente de continuidad','{"evidenceRequired":true}','58000000-0000-0000-0000-000000000001');

set local role authenticated;
select set_config('request.jwt.claim.role','authenticated',true); select set_config('request.jwt.claim.sub','58000000-0000-0000-0000-000000000001',true); select set_config('request.jwt.claim.aal','aal2',true);

select public.configure_next_evolution('activation','{"capabilityKey":"voice_provider","providerKey":"voice-sandbox","environment":"sandbox","checklist":["security","connectivity"],"requiredEvidence":["probe","rollback"],"credentialReference":"vault://voice-managed"}');
select public.configure_next_evolution('policy','{"policyKey":"contact-safe","policyType":"contact","visualDefinition":{"nodes":[{"type":"condition"},{"type":"action"}],"edges":[[0,1]]},"compiledDefinition":{"if":{"field":"risk","operator":"gte","value":"high"},"then":{"action":"human_review"}}}');
select public.configure_next_evolution('marketplace',jsonb_build_object('integrationKey','erp-certified','version','1.0.0','publisherReference','publisher://verified','manifestReference','registry://erp/1.0.0','manifestSha256',repeat('a',64),'permissions',jsonb_build_array('reports:read'),'certificationProfile',jsonb_build_object('securityReview',true)));
select public.configure_next_evolution('country_profile','{"countryCode":"PE","configuration":{"currency":"PEN","timezone":"America/Lima","retentionDays":2555},"legalEvidenceReference":"legal://pe/review-1"}');

select public.request_next_evolution('forecast',jsonb_build_object('name','Liquidez 90 días','baseCurrency','PEN','from',current_date,'to',current_date+90,'assumptions',jsonb_build_object('method','bounded-scenario','causal',false)),'next-forecast-0001');
select public.request_next_evolution('field_sync',jsonb_build_object('deviceReferenceHash',repeat('b',64),'operationCount',2,'payloadReference','storage://field/test','payloadSha256',repeat('c',64)),'next-field-0001');
select public.request_next_evolution('model_review','{"modelKey":"collection-priority","modelVersion":"candidate","reviewType":"drift","metrics":{"sampleSize":600},"thresholds":{"minimumSample":500},"findings":["Revisión requerida"]}','next-model-0001');
select public.request_next_evolution('accessibility_audit','{"route":"/","standard":"wcag_2_2_aaa","assistiveTechnology":"screen-reader-real-device","environment":"staging","releaseId":"release-next-test"}','next-accessibility-0001');
select public.request_next_evolution('incident_event','{"incidentId":"58000000-0000-0000-0000-000000003001","eventType":"mitigation","detail":{"action":"isolate-provider"},"evidenceReference":"evidence://incident/mitigation"}','next-incident-0001');
select public.request_next_evolution('case_event','{"caseId":"58000000-0000-0000-0000-000000002001","eventType":"note","detail":{"note":"Seguimiento documentado"},"status":"investigating"}','next-case-0001');
select public.request_next_evolution('natural_query','{"query":"Muéstrame facturas vencidas"}','next-query-0001');
select public.request_next_evolution('natural_query','{"query":"Muéstrame facturas vencidas"}','next-query-0001');

select public.request_strategic_operation('policy_simulation',jsonb_build_object('policyType','contact','policyKey','contact-safe','configuration',jsonb_build_object('version',1),'from',current_date-90,'to',current_date),'next-policy-simulation');
select public.request_next_evolution('policy_submission',jsonb_build_object('policyId',(select id from public.policy_design_versions limit 1),'simulationId',(select id from public.policy_simulation_runs where policy_key='contact-safe')),'next-policy-submit');

reset role; select set_config('request.jwt.claim.role','service_role',true);
select public.record_next_evolution_evidence('58000000-0000-0000-0000-000000000010','activation',jsonb_build_object('runId',(select id from public.capability_activation_runs limit 1),'evidenceReference','evidence://provider/voice','evidenceSha256',repeat('d',64)));
select public.record_next_evolution_evidence('58000000-0000-0000-0000-000000000010','marketplace',jsonb_build_object('installationId',(select id from public.integration_marketplace_installations limit 1),'certificationProfile',jsonb_build_object('sandboxPassed',true,'securityReview',true,'leastPrivilege',true)));
select public.record_next_evolution_evidence('58000000-0000-0000-0000-000000000010','model',jsonb_build_object('reviewId',(select id from public.model_governance_reviews limit 1),'evidenceReference','evidence://model/drift','metrics',jsonb_build_object('sampleSize',600,'drift',0.03),'findings',jsonb_build_array('Dentro del umbral')));
select public.record_next_evolution_evidence('58000000-0000-0000-0000-000000000010','field_sync',jsonb_build_object('batchId',(select id from public.field_sync_batches limit 1),'status','applied','conflictSummary',jsonb_build_object('count',0)));
select public.record_next_evolution_evidence('58000000-0000-0000-0000-000000000010','profitability',jsonb_build_object('from',current_date-30,'to',current_date,'dimensionType','channel','dimensionKey','email','currency','PEN','recoveredAmount',3000,'directCost',200,'allocatedCost',100,'sourceReferences',jsonb_build_array('payments','provider-costs'),'evidenceSha256',repeat('e',64)));
select public.run_strategic_expansion_automation(20); select public.run_next_evolution_automation(20); select public.run_next_evolution_automation(20);
select public.record_next_evolution_evidence('58000000-0000-0000-0000-000000000010','accessibility',jsonb_build_object('runId',(select id from public.accessibility_audit_runs limit 1),'status','passed','violations',jsonb_build_array(),'evidenceReference','evidence://accessibility/real-device','evidenceSha256',repeat('f',64)));

set local role authenticated; select set_config('request.jwt.claim.role','authenticated',true); select set_config('request.jwt.claim.sub','58000000-0000-0000-0000-000000000001',true); select set_config('request.jwt.claim.aal','aal2',true);
do $$ declare console jsonb; begin console:=public.next_evolution_console();
  if jsonb_array_length(console->'approvals')<>6 or jsonb_array_length(console->'activations')<>1 or jsonb_array_length(console->'cases')<>1
    or jsonb_array_length(console->'recommendations')<>1 or jsonb_array_length(console->'alerts')<3 or jsonb_array_length(console->'policies')<>1
    or jsonb_array_length(console->'quality')<>1 or jsonb_array_length(console->'forecasts')<>1 or jsonb_array_length(console->'fieldSync')<>1
    or jsonb_array_length(console->'incidents')<>1 or jsonb_array_length(console->'models')<>1 or jsonb_array_length(console->'integrations')<>1
    or jsonb_array_length(console->'countries')<>1 or jsonb_array_length(console->'profitability')<>1 or jsonb_array_length(console->'accessibilityAudits')<>1 then
    raise exception 'Consola de próxima evolución incompleta: %',console; end if;
  if (console->'executive'->>'overdueAmount')::numeric<>2000 or (select status from public.accessibility_audit_runs limit 1)<>'passed' then raise exception 'Resumen o evidencia accesible incorrecta.'; end if;
  if (select count(*) from public.data_intelligence_records where record_type='natural_language_query')<>1 then raise exception 'La consulta natural no fue idempotente.'; end if;
  if exists(select 1 from public.data_intelligence_records where record_type='natural_language_query' and (payload->>'dynamicSql')::boolean) then raise exception 'La consulta natural usó SQL dinámico.'; end if;
end $$;

select set_config('request.jwt.claim.sub','58000000-0000-0000-0000-000000000002',true);
select public.decide_next_evolution('activation',(select id from public.capability_activation_runs limit 1),'approve');
select public.decide_next_evolution('policy',(select id from public.policy_design_versions limit 1),'approve');
select public.decide_next_evolution('model',(select id from public.model_governance_reviews limit 1),'approve');
select public.decide_next_evolution('marketplace',(select id from public.integration_marketplace_installations limit 1),'approve');
select public.decide_next_evolution('country',(select id from public.country_capability_profiles limit 1),'approve');
select public.decide_next_evolution('forecast',(select id from public.liquidity_forecast_scenarios limit 1),'approve');

do $$ begin
  if exists(select 1 from public.capability_activation_runs where status<>'approved' or approved_by=requested_by) or exists(select 1 from public.policy_design_versions where status<>'approved' or approved_by=created_by)
    or exists(select 1 from public.model_governance_reviews where status<>'approved' or approved_by=requested_by) or exists(select 1 from public.integration_marketplace_installations where status<>'approved' or approved_by=requested_by)
    or exists(select 1 from public.country_capability_profiles where status<>'approved' or approved_by=requested_by) or exists(select 1 from public.liquidity_forecast_scenarios where status<>'approved' or approved_by=requested_by) then
    raise exception 'Falló la aprobación separada.'; end if;
  if (select forecast->>'causal' from public.liquidity_forecast_scenarios limit 1)<>'false' then raise exception 'El forecast se presentó como causal.'; end if;
  if (select contribution_amount from public.profitability_snapshots limit 1)<>2700 then raise exception 'La rentabilidad derivada es incorrecta.'; end if;
end $$;

select public.request_next_evolution('policy_publish',jsonb_build_object('policyId',(select id from public.policy_design_versions limit 1),'policyKey','contact-safe'),'next-policy-publish');
select public.request_next_evolution('country_activate',jsonb_build_object('profileId',(select id from public.country_capability_profiles limit 1),'countryCode','PE'),'next-country-activate');
reset role; select set_config('request.jwt.claim.role','service_role',true);
select public.record_next_evolution_evidence('58000000-0000-0000-0000-000000000010','activation',jsonb_build_object('runId',(select id from public.capability_activation_runs limit 1),'status','active','evidenceReference','evidence://provider/voice-active','evidenceSha256',repeat('1',64)));
select public.record_next_evolution_evidence('58000000-0000-0000-0000-000000000010','marketplace',jsonb_build_object('installationId',(select id from public.integration_marketplace_installations limit 1),'status','installed','certificationProfile',jsonb_build_object('sandboxPassed',true,'productionInstalled',true)));
do $$ begin if (select status from public.policy_design_versions limit 1)<>'published' or (select status from public.country_capability_profiles limit 1)<>'active'
  or (select status from public.capability_activation_runs limit 1)<>'active' or (select status from public.integration_marketplace_installations limit 1)<>'installed' then
  raise exception 'El ciclo de activación final no quedó completo.'; end if; end $$;

set local role authenticated; select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','58000000-0000-0000-0000-000000000003',true);
do $$ begin if jsonb_array_length(public.next_evolution_console()->'activations')<>0 then raise exception 'RLS cruzó organizaciones.'; end if; end $$;

rollback;
