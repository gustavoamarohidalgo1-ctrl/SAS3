\set ON_ERROR_STOP on

begin;

do $$
declare
  missing_rls integer;
  api_response jsonb;
  slo_evaluation jsonb;
  dr_evaluation jsonb;
  release_evaluation jsonb;
  tenant_isolation_evaluation jsonb;
  placement_evaluation jsonb;
  analytics_month date :=
    (date_trunc('month', current_date) - interval '3 months')::date;
begin
  if to_regclass('public.organizations') is null
     or to_regclass('public.invoices') is null
     or to_regclass('public.payments') is null
     or to_regclass('public.audit_events') is null
     or to_regclass('public.api_clients') is null
     or to_regclass('private.api_client_secrets') is null
     or to_regclass('private.api_request_buckets') is null
     or to_regclass('private.api_slo_windows') is null
     or to_regclass('private.dr_drill_evidence') is null
     or to_regclass('private.release_evidence') is null
     or to_regclass('private.infrastructure_topology_evidence') is null
     or to_regclass('private.provider_credential_evidence') is null
     or to_regclass('private.deployment_identity') is null
     or to_regclass('private.organization_provisioning_records') is null
     or to_regclass('private.tenant_isolation_evidence') is null
     or to_regclass('private.regional_analytics_runs') is null
     or to_regclass('private.regional_portfolio_metrics_monthly') is null
     or to_regclass('public.outbox_events') is null
     or to_regclass('public.retention_runs') is null
     or to_regclass('public.tax_sync_jobs') is null
     or to_regclass('public.tax_documents_staging') is null
     or to_regclass('public.bank_connections') is null
     or to_regclass('public.bank_sync_jobs') is null
     or to_regclass('public.bank_movements') is null then
    raise exception 'La restauración no contiene todas las tablas críticas.';
  end if;

  if to_regclass('public.financial_approval_requests') is null
     or to_regclass('public.collection_rule_versions') is null
     or to_regclass('public.payment_intents') is null
     or to_regclass('public.payment_provider_events') is null
     or to_regclass('public.payment_receipts') is null then
    raise exception 'La restauración no contiene el plano de control financiero.';
  end if;
  if to_regclass('public.ledger_transactions') is null
     or to_regclass('public.ledger_entries') is null
     or to_regclass('public.payment_refunds') is null
     or to_regclass('public.payment_chargebacks') is null
     or to_regclass('public.payment_reconciliation_exceptions') is null
     or to_regclass('public.dead_letter_events') is null
     or to_regclass('public.audit_chain_anchors') is null
     or to_regclass('public.financial_slo_windows') is null then
    raise exception 'La restauración no contiene la operación financiera endurecida.';
  end if;
  if to_regclass('public.payment_settlements') is null
     or to_regclass('public.payment_settlement_lines') is null
     or to_regclass('public.accounting_periods') is null
     or to_regclass('public.provider_circuit_breakers') is null
     or to_regclass('public.financial_evidence_exports') is null
     or to_regclass('public.financial_export_jobs') is null
     or to_regclass('public.financial_incidents') is null then
    raise exception 'La restauración no contiene la operación financiera productiva.';
  end if;

  select count(*) into missing_rls
  from pg_class
  where oid in (
    'public.organizations'::regclass,
    'public.clients'::regclass,
    'public.invoices'::regclass,
    'public.payments'::regclass,
    'public.audit_events'::regclass,
    'public.api_clients'::regclass,
    'public.outbox_events'::regclass,
    'public.retention_runs'::regclass,
    'public.tax_sync_jobs'::regclass,
    'public.tax_documents_staging'::regclass,
    'public.bank_connections'::regclass,
    'public.bank_sync_jobs'::regclass,
    'public.bank_movements'::regclass,
    'public.payment_settlements'::regclass,
    'public.accounting_periods'::regclass,
    'public.provider_circuit_breakers'::regclass,
    'public.financial_export_jobs'::regclass
  )
  and not relrowsecurity;
  if missing_rls <> 0 then
    raise exception 'Hay % tablas críticas sin RLS.', missing_rls;
  end if;

  if to_regprocedure(
    'public.register_payment(uuid,numeric,text,text,text,text)'
  ) is null then
    raise exception 'Falta el RPC transaccional register_payment.';
  end if;
  if to_regprocedure(
    'public.register_bulk_payment(jsonb,text,text,text)'
  ) is null then
    raise exception 'Falta el RPC transaccional register_bulk_payment.';
  end if;
  if to_regprocedure('public.request_financial_approval(text,jsonb,numeric,text,text,text)') is null
     or to_regprocedure('public.decide_financial_approval(uuid,text,text)') is null
     or to_regprocedure('public.prepare_payment_intent(uuid,numeric,text,text)') is null
     or to_regprocedure('public.workspace_operational_health()') is null
     or to_regprocedure('public.verify_workspace_audit_chain()') is null
     or to_regprocedure('public.request_payment_refund(uuid,numeric,text)') is null
     or to_regprocedure('public.decide_payment_refund(uuid,text,text)') is null
     or to_regprocedure('public.claim_approved_payment_refunds(integer)') is null
     or to_regprocedure('public.record_external_audit_anchor(uuid,bigint,text,text)') is null
     or to_regprocedure('public.capture_financial_slo_windows()') is null then
    raise exception 'Faltan RPC críticos del plano de control financiero.';
  end if;
  if to_regprocedure('public.ingest_payment_settlement(uuid,jsonb)') is null
     or to_regprocedure('public.reconcile_payment_settlement(uuid)') is null
     or to_regprocedure('public.close_accounting_period(uuid,text)') is null
     or to_regprocedure('public.financial_operations_console()') is null
     or to_regprocedure('public.request_financial_export(uuid,text)') is null
     or to_regprocedure('public.request_financial_evidence_export(uuid)') is null
     or to_regprocedure('public.record_payment_provider_outcome(uuid,text,boolean,text)') is null then
    raise exception 'Faltan RPC críticos de operación financiera productiva.';
  end if;
  if to_regprocedure('public.portfolio_summary()') is null then
    raise exception 'Falta el resumen financiero autoritativo.';
  end if;
  if to_regprocedure(
    'public.execute_read_api_request(text,text,jsonb)'
  ) is null or to_regprocedure(
    'public.authorize_read_api_request(text,text)'
  ) is null or to_regprocedure(
    'public.execute_authorized_read_api_request(uuid,text,jsonb)'
  ) is null or to_regprocedure(
    'public.create_api_client(text,public.api_scope[],integer,timestamp with time zone,text,text,text)'
  ) is null or to_regprocedure(
    'public.rotate_api_client(uuid)'
  ) is null or to_regprocedure(
    'public.revoke_api_client(uuid)'
  ) is null then
    raise exception 'Falta la frontera de credenciales para integradores.';
  end if;
  if to_regprocedure(
    'public.record_api_slo_window(text,text,text,text,text,timestamp with time zone,timestamp with time zone,bigint,bigint,bigint,bigint,bigint,numeric,numeric,numeric,text)'
  ) is null or to_regprocedure(
    'public.evaluate_api_slo(timestamp with time zone,interval)'
  ) is null or to_regprocedure(
    'public.purge_api_slo_windows(timestamp with time zone)'
  ) is null then
    raise exception 'Falta la frontera privada de evidencia SLO.';
  end if;
  if to_regprocedure(
    'public.record_dr_drill_evidence(text,text,text,text,timestamp with time zone,timestamp with time zone,timestamp with time zone,timestamp with time zone,boolean,boolean,boolean,boolean,bigint,bigint,text)'
  ) is null or to_regprocedure(
    'public.evaluate_dr_readiness(text,timestamp with time zone,interval)'
  ) is null or to_regprocedure(
    'public.purge_dr_drill_evidence(timestamp with time zone)'
  ) is null then
    raise exception 'Falta la frontera privada de evidencia DR.';
  end if;
  if to_regprocedure(
    'public.record_release_evidence(text,text,text,text,text,text,text,text,timestamp with time zone,timestamp with time zone,timestamp with time zone,timestamp with time zone,bigint,bigint,bigint,numeric,numeric,numeric,numeric,integer,boolean,boolean,boolean,text)'
  ) is null or to_regprocedure(
    'public.evaluate_release_readiness(text,timestamp with time zone,interval)'
  ) is null or to_regprocedure(
    'public.purge_release_evidence(timestamp with time zone)'
  ) is null then
    raise exception 'Falta la frontera privada de evidencia de release.';
  end if;
  if to_regprocedure(
    'public.evaluate_production_reliability(timestamp with time zone)'
  ) is null then
    raise exception 'Falta el evaluador agregado de producción.';
  end if;
  if to_regprocedure(
    'public.configure_deployment_identity(text,text,text)'
  ) is null or to_regprocedure(
    'public.evaluate_deployment_placement(text)'
  ) is null then
    raise exception 'Falta la frontera de identidad regional.';
  end if;
  if to_regprocedure(
    'public.provision_organization(text,text,text,text,uuid,text)'
  ) is null then
    raise exception 'Falta el caso de uso de provisioning regional.';
  end if;
  if to_regprocedure(
    'public.record_infrastructure_topology_evidence(text,text,text,text,text,text,text,integer,integer,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text,timestamp with time zone)'
  ) is null or to_regprocedure(
    'public.evaluate_infrastructure_readiness(text,timestamp with time zone,interval)'
  ) is null or to_regprocedure(
    'public.purge_infrastructure_topology_evidence(timestamp with time zone)'
  ) is null then
    raise exception 'Falta la frontera de evidencia multi-zona.';
  end if;
  if to_regprocedure(
    'public.record_provider_credential_evidence(text,text,text,text,text,text,text,text,boolean,boolean,boolean,boolean,boolean,boolean,text,text,timestamp with time zone,timestamp with time zone,text,text,timestamp with time zone,timestamp with time zone,text,timestamp with time zone)'
  ) is null or to_regprocedure(
    'public.evaluate_provider_credential_readiness(text,timestamp with time zone,interval)'
  ) is null or to_regprocedure(
    'public.purge_provider_credential_evidence(timestamp with time zone)'
  ) is null then
    raise exception 'Falta la frontera de evidencia de credenciales.';
  end if;
  if to_regprocedure(
    'public.record_tenant_isolation_evidence(text,text,text,text,text,integer,integer,integer,integer,bigint,bigint,bigint,boolean,boolean,text,timestamp with time zone)'
  ) is null or to_regprocedure(
    'public.evaluate_tenant_isolation_readiness(text,timestamp with time zone,interval)'
  ) is null or to_regprocedure(
    'public.purge_tenant_isolation_evidence(timestamp with time zone)'
  ) is null or to_regprocedure(
    'public.tenant_isolation_policy_snapshot()'
  ) is null then
    raise exception 'Falta la frontera privada de aislamiento multiempresa.';
  end if;
  if to_regprocedure(
    'public.refresh_regional_portfolio_analytics(date)'
  ) is null or to_regprocedure(
    'public.regional_portfolio_analytics(date,date)'
  ) is null or to_regprocedure(
    'public.purge_regional_analytics(date)'
  ) is null then
    raise exception 'Falta la frontera privada de analítica regional.';
  end if;
  if has_function_privilege(
    'authenticated',
    'public.execute_read_api_request(text,text,jsonb)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.authorize_read_api_request(text,text)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.execute_authorized_read_api_request(uuid,text,jsonb)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.record_api_slo_window(text,text,text,text,text,timestamp with time zone,timestamp with time zone,bigint,bigint,bigint,bigint,bigint,numeric,numeric,numeric,text)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.evaluate_api_slo(timestamp with time zone,interval)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.record_dr_drill_evidence(text,text,text,text,timestamp with time zone,timestamp with time zone,timestamp with time zone,timestamp with time zone,boolean,boolean,boolean,boolean,bigint,bigint,text)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.evaluate_dr_readiness(text,timestamp with time zone,interval)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.record_release_evidence(text,text,text,text,text,text,text,text,timestamp with time zone,timestamp with time zone,timestamp with time zone,timestamp with time zone,bigint,bigint,bigint,numeric,numeric,numeric,numeric,integer,boolean,boolean,boolean,text)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.evaluate_release_readiness(text,timestamp with time zone,interval)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.evaluate_production_reliability(timestamp with time zone)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.configure_deployment_identity(text,text,text)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.evaluate_deployment_placement(text)',
    'EXECUTE'
  ) or has_table_privilege(
    'authenticated',
    'private.deployment_identity',
    'SELECT'
  ) or has_function_privilege(
    'authenticated',
    'public.provision_organization(text,text,text,text,uuid,text)',
    'EXECUTE'
  ) or has_table_privilege(
    'authenticated',
    'private.organization_provisioning_records',
    'SELECT'
  ) or has_function_privilege(
    'authenticated',
    'public.record_infrastructure_topology_evidence(text,text,text,text,text,text,text,integer,integer,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text,timestamp with time zone)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.evaluate_infrastructure_readiness(text,timestamp with time zone,interval)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.record_provider_credential_evidence(text,text,text,text,text,text,text,text,boolean,boolean,boolean,boolean,boolean,boolean,text,text,timestamp with time zone,timestamp with time zone,text,text,timestamp with time zone,timestamp with time zone,text,timestamp with time zone)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.evaluate_provider_credential_readiness(text,timestamp with time zone,interval)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.record_tenant_isolation_evidence(text,text,text,text,text,integer,integer,integer,integer,bigint,bigint,bigint,boolean,boolean,text,timestamp with time zone)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.evaluate_tenant_isolation_readiness(text,timestamp with time zone,interval)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.tenant_isolation_policy_snapshot()',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.refresh_regional_portfolio_analytics(date)',
    'EXECUTE'
  ) or has_function_privilege(
    'authenticated',
    'public.regional_portfolio_analytics(date,date)',
    'EXECUTE'
  ) or has_schema_privilege('authenticated', 'private', 'USAGE') then
    raise exception 'La restauración amplió privilegios sobre secretos.';
  end if;
  if not has_function_privilege(
    'service_role',
    'public.execute_read_api_request(text,text,jsonb)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.authorize_read_api_request(text,text)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.execute_authorized_read_api_request(uuid,text,jsonb)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.record_api_slo_window(text,text,text,text,text,timestamp with time zone,timestamp with time zone,bigint,bigint,bigint,bigint,bigint,numeric,numeric,numeric,text)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.evaluate_api_slo(timestamp with time zone,interval)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.purge_api_slo_windows(timestamp with time zone)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.record_dr_drill_evidence(text,text,text,text,timestamp with time zone,timestamp with time zone,timestamp with time zone,timestamp with time zone,boolean,boolean,boolean,boolean,bigint,bigint,text)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.evaluate_dr_readiness(text,timestamp with time zone,interval)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.purge_dr_drill_evidence(timestamp with time zone)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.record_release_evidence(text,text,text,text,text,text,text,text,timestamp with time zone,timestamp with time zone,timestamp with time zone,timestamp with time zone,bigint,bigint,bigint,numeric,numeric,numeric,numeric,integer,boolean,boolean,boolean,text)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.evaluate_release_readiness(text,timestamp with time zone,interval)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.purge_release_evidence(timestamp with time zone)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.evaluate_production_reliability(timestamp with time zone)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.configure_deployment_identity(text,text,text)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.evaluate_deployment_placement(text)',
    'EXECUTE'
  ) or has_table_privilege(
    'service_role',
    'private.deployment_identity',
    'INSERT'
  ) or not has_function_privilege(
    'service_role',
    'public.provision_organization(text,text,text,text,uuid,text)',
    'EXECUTE'
  ) or has_table_privilege(
    'service_role',
    'private.organization_provisioning_records',
    'INSERT'
  ) or not has_function_privilege(
    'service_role',
    'public.record_infrastructure_topology_evidence(text,text,text,text,text,text,text,integer,integer,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text,timestamp with time zone)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.evaluate_infrastructure_readiness(text,timestamp with time zone,interval)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.purge_infrastructure_topology_evidence(timestamp with time zone)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.record_provider_credential_evidence(text,text,text,text,text,text,text,text,boolean,boolean,boolean,boolean,boolean,boolean,text,text,timestamp with time zone,timestamp with time zone,text,text,timestamp with time zone,timestamp with time zone,text,timestamp with time zone)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.evaluate_provider_credential_readiness(text,timestamp with time zone,interval)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.purge_provider_credential_evidence(timestamp with time zone)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.record_tenant_isolation_evidence(text,text,text,text,text,integer,integer,integer,integer,bigint,bigint,bigint,boolean,boolean,text,timestamp with time zone)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.evaluate_tenant_isolation_readiness(text,timestamp with time zone,interval)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.purge_tenant_isolation_evidence(timestamp with time zone)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.tenant_isolation_policy_snapshot()',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.refresh_regional_portfolio_analytics(date)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.regional_portfolio_analytics(date,date)',
    'EXECUTE'
  ) or not has_function_privilege(
    'service_role',
    'public.purge_regional_analytics(date)',
    'EXECUTE'
  ) then
    raise exception 'La restauración perdió el permiso del backend API.';
  end if;
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'api_clients'
      and column_name in ('api_key', 'secret', 'secret_hash')
  ) then
    raise exception 'La restauración expuso secretos en el esquema público.';
  end if;
  if not exists (
    select 1
    from public.api_clients
    where id = '30000000-0000-0000-0000-000000009000'
      and environment = 'sandbox'
      and contact_name = 'Restore operator'
      and contact_email = 'restore@example.test'
  ) then
    raise exception 'La restauración perdió el inventario del integrador.';
  end if;
  api_response := public.execute_read_api_request(
    encode(digest(
      'cc_live_300000000000_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      'sha256'
    ), 'hex'),
    'portfolio',
    '{}'::jsonb
  );
  if api_response ->> 'status' <> 'sandbox'
     or api_response ->> 'apiEnvironment' <> 'sandbox'
     or api_response ? 'data' then
    raise exception 'La API key restaurada no funciona: %.', api_response;
  end if;
  if not exists (
    select 1
    from private.api_slo_windows
    where source = 'restore-synthetic'
      and probe_country_code = 'PE'
      and deployment_region = 'south-america-west'
      and request_count = 100
      and p95_ms = 20
      and evidence_url = 'ci://restore/slo-window'
  ) then
    raise exception 'La restauración perdió la evidencia SLO agregada.';
  end if;
  slo_evaluation := public.evaluate_api_slo(
    clock_timestamp(),
    interval '1 hour'
  );
  if slo_evaluation ->> 'status' <> 'insufficient_evidence'
     or (slo_evaluation ->> 'requestCount')::bigint <> 100
     or slo_evaluation -> 'missingCountries' = '[]'::jsonb then
    raise exception 'La evaluación SLO restaurada es incorrecta: %.',
      slo_evaluation;
  end if;
  if not exists (
    select 1
    from private.dr_drill_evidence
    where source = 'restore-fixture'
      and environment = 'ci'
      and data_region = 'south-america-west'
      and recovery_mode = 'logical_dump'
      and rto_seconds = 120
      and rpo_seconds = 0
      and integrity_verified
      and isolation_verified
      and application_smoke_verified
      and evidence_url = 'ci://restore/dr-evidence'
  ) then
    raise exception 'La restauración perdió la evidencia DR agregada.';
  end if;
  dr_evaluation := public.evaluate_dr_readiness(
    'ci',
    clock_timestamp(),
    interval '100 days'
  );
  if dr_evaluation ->> 'status' <> 'insufficient_evidence'
     or jsonb_array_length(dr_evaluation -> 'latestEvidence') <> 1
     or not (dr_evaluation -> 'missingRegions' ? 'north-america') then
    raise exception 'La evaluación DR restaurada es incorrecta: %.',
      dr_evaluation;
  end if;
  if not exists (
    select 1
    from private.release_evidence
    where source = 'restore-release-fixture'
      and environment = 'ci'
      and data_region = 'south-america-west'
      and release_id = 'restore-release-v1'
      and availability_percent = 100
      and p95_ms = 20
      and interruption_seconds = 0
      and smoke_verified
      and backward_compatibility_verified
      and rollback_verified
      and evidence_url = 'ci://restore/release-evidence'
  ) then
    raise exception 'La restauración perdió la evidencia de release.';
  end if;
  release_evaluation := public.evaluate_release_readiness(
    'ci', clock_timestamp(), interval '8 days'
  );
  if release_evaluation ->> 'status' <> 'healthy'
     or not (release_evaluation ->> 'weeklyTargetMet')::boolean
     or jsonb_array_length(release_evaluation -> 'latestEvidence') <> 1 then
    raise exception 'La evaluación de release restaurada es incorrecta: %.',
      release_evaluation;
  end if;
  if not exists (
    select 1
    from private.infrastructure_topology_evidence
    where source = 'restore-topology-fixture'
      and environment = 'production'
      and data_region = 'south-america-west'
      and attestation_id = 'restore-topology-v1'
      and api_zone_count = 2
      and database_zone_count = 2
      and load_balancer_health_verified
      and database_ha_verified
      and pitr_enabled
      and backups_encrypted
      and private_networking_enabled
      and secrets_region_scoped
      and data_residency_verified
      and evidence_url = 'ci://restore/topology-evidence'
  ) then
    raise exception 'La restauración perdió la evidencia multi-zona.';
  end if;
  if not exists (
    select 1
    from private.provider_credential_evidence
    where source = 'restore-credential-fixture'
      and environment = 'production'
      and data_region = 'south-america-west'
      and attestation_id = 'restore-credential-v1'
      and broker_region_scoped
      and workload_identity_verified
      and cross_organization_denied
      and cross_region_denied
      and previous_version_revoked
      and audit_redaction_verified
      and evidence_url = 'ci://restore/provider-credentials'
  ) then
    raise exception 'La restauración perdió evidencia de credenciales.';
  end if;
  if not exists (
    select 1
    from private.deployment_identity
    where singleton
      and environment = 'ci'
      and data_region = 'south-america-west'
      and deployment_id = 'restore-south-v1'
  ) then
    raise exception 'La restauración perdió la identidad regional.';
  end if;
  placement_evaluation := public.evaluate_deployment_placement('ci');
  if placement_evaluation ->> 'status' <> 'healthy'
     or placement_evaluation ->> 'dataRegion' <> 'south-america-west'
     or (placement_evaluation ->> 'misplacedOrganizationCount')::bigint <> 0
  then
    raise exception 'La colocación restaurada es incorrecta: %.',
      placement_evaluation;
  end if;
  if not exists (
    select 1
    from private.organization_provisioning_records records
    join public.organizations organizations
      on organizations.id = records.organization_id
    join public.profiles profiles
      on profiles.organization_id = organizations.id
    where records.idempotency_key = 'restore-provision-0001'
      and records.country_code = 'PE'
      and records.data_region = 'south-america-west'
      and organizations.name = 'Empresa Provisionada Restore'
      and organizations.tax_id_normalized = '20555555555'
      and profiles.id = '30000000-0000-0000-0000-000000009500'
      and profiles.role = 'owner'
  ) then
    raise exception 'La restauración perdió el provisioning del tenant.';
  end if;
  if not (
    public.provision_organization(
      'restore-provision-0001',
      'Empresa Provisionada Restore',
      'PE',
      '20-555-555-555',
      '30000000-0000-0000-0000-000000009500',
      'Propietaria Restore'
    ) ->> 'duplicate'
  )::boolean then
    raise exception 'El replay de provisioning restaurado no fue idempotente.';
  end if;
  if not exists (
    select 1
    from private.tenant_isolation_evidence
    where source = 'restore-isolation-fixture'
      and environment = 'production'
      and data_region = 'south-america-west'
      and assessment_id = 'restore-isolation-v1'
      and policy_digest = repeat('8', 64)
      and rls_table_count = 33
      and tested_table_count = 33
      and tested_rpc_count = 12
      and tenant_pair_count = 2
      and unauthorized_read_count = 0
      and unauthorized_write_count = 0
      and unauthorized_financial_mutation_count = 0
      and privileged_bypass_reviewed
      and api_tenant_selector_rejected
      and evidence_url = 'ci://restore/tenant-isolation-evidence'
  ) then
    raise exception 'La restauración perdió la evidencia de aislamiento.';
  end if;
  tenant_isolation_evaluation :=
    public.evaluate_tenant_isolation_readiness(
      'production', clock_timestamp(), interval '31 days'
    );
  if tenant_isolation_evaluation ->> 'status' <> 'insufficient_evidence'
     or jsonb_array_length(
       tenant_isolation_evaluation -> 'latestEvidence'
     ) <> 1
     or not (
       tenant_isolation_evaluation -> 'missingRegions' ? 'north-america'
     ) then
    raise exception 'La evaluación de aislamiento restaurada es incorrecta: %.',
      tenant_isolation_evaluation;
  end if;
  if not exists (
    select 1
    from public.regional_portfolio_analytics(analytics_month, analytics_month)
    where country_code = 'PE'
      and currency = 'PEN'
      and organization_count_bucket = 20
      and invoice_count_bucket = 100
      and original_amount_bucket = 100000
      and outstanding_amount_bucket = 60000
      and collection_rate_bucket_bps = 4000
      and policy_version = 'regional-k20-v1'
  ) then
    raise exception 'La restauración perdió la analítica regional privada.';
  end if;
  if to_regprocedure(
    'public.search_invoice_page(text,text,date,uuid,integer)'
  ) is null then
    raise exception 'Falta la búsqueda paginada autoritativa.';
  end if;
  if to_regprocedure(
    'public.search_client_page(text,text,uuid,integer)'
  ) is null or to_regprocedure(
    'public.workspace_client_window(uuid[],text[],integer)'
  ) is null or to_regprocedure(
    'public.client_risk_summary()'
  ) is null then
    raise exception 'Falta el read model acotado de clientes.';
  end if;
  if to_regclass('public.invoices_workspace_open_idx') is null
     or to_regclass('public.invoices_page_idx') is null
     or to_regclass('public.clients_page_idx') is null
     or to_regclass('public.payments_summary_idx') is null then
    raise exception 'Faltan índices críticos del read model.';
  end if;
  if public.currency_fraction_digits('CLP') <> 0
     or public.currency_fraction_digits('PEN') <> 2
     or public.currency_fraction_digits('XYZ') is not null then
    raise exception 'El catálogo de precisión monetaria no fue restaurado.';
  end if;
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'credit_evaluations'
      and column_name = 'currency'
  ) then
    raise exception 'Falta la moneda explícita en evaluaciones de crédito.';
  end if;
  if to_regprocedure(
    'public.fanout_outbox_events(text,integer)'
  ) is null then
    raise exception 'Falta el dispatcher Outbox.';
  end if;
  if to_regprocedure(
    'public.apply_retention_policies(timestamp with time zone,integer)'
  ) is null then
    raise exception 'Falta el ejecutor idempotente de retención.';
  end if;
  if to_regprocedure(
    'public.feature_enabled(text,uuid,timestamp with time zone)'
  ) is null then
    raise exception 'Falta la resolución de feature flags.';
  end if;
  if to_regprocedure(
    'public.enqueue_tax_sync(date,date,text)'
  ) is null or to_regprocedure(
    'public.claim_tax_sync_jobs(text,integer)'
  ) is null or to_regprocedure(
    'public.complete_tax_sync_job(uuid,text,boolean,jsonb,text)'
  ) is null then
    raise exception 'Falta la frontera tributaria asíncrona.';
  end if;
  if to_regprocedure(
    'public.review_tax_document(uuid,text,text,text)'
  ) is null then
    raise exception 'Falta la promoción tributaria revisable.';
  end if;
  if to_regprocedure(
    'public.enqueue_bank_sync(date,date,text)'
  ) is null or to_regprocedure(
    'public.claim_bank_sync_jobs(text,integer)'
  ) is null or to_regprocedure(
    'public.complete_bank_sync_job(uuid,text,boolean,jsonb,text)'
  ) is null or to_regprocedure(
    'public.review_bank_movement(uuid,text,uuid,text,text)'
  ) is null then
    raise exception 'Falta la frontera bancaria reemplazable.';
  end if;
  if to_regprocedure(
    'public.normalize_tax_identifier(text)'
  ) is null or public.normalize_tax_identifier('mx-rfc 123') <> 'MXRFC123' then
    raise exception 'Falta la normalización fiscal regional.';
  end if;
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'invoices'
      and column_name = 'source_external_id'
  ) then
    raise exception 'Las facturas restauradas no conservan procedencia.';
  end if;
  if (
    select count(*)
    from public.country_packs
    where tax_provider is not null
  ) <> 5 then
    raise exception 'Los paquetes regionales perdieron sus adaptadores tributarios.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.payments'::regclass
      and tgname = 'payments_are_immutable'
      and tgenabled <> 'D'
  ) then
    raise exception 'El trigger de pagos inmutables no está activo.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.audit_events'::regclass
      and tgname = 'audit_events_are_immutable'
      and tgenabled <> 'D'
  ) then
    raise exception 'El trigger de auditoría inmutable no está activo.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'private.api_slo_windows'::regclass
      and tgname = 'api_slo_windows_are_immutable'
      and tgenabled <> 'D'
  ) then
    raise exception 'El trigger de evidencia SLO inmutable no está activo.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'private.dr_drill_evidence'::regclass
      and tgname = 'dr_drill_evidence_is_immutable'
      and tgenabled <> 'D'
  ) then
    raise exception 'El trigger de evidencia DR inmutable no está activo.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'private.release_evidence'::regclass
      and tgname = 'release_evidence_is_immutable'
      and tgenabled <> 'D'
  ) then
    raise exception 'El trigger de evidencia de release no está activo.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'private.infrastructure_topology_evidence'::regclass
      and tgname = 'infrastructure_topology_evidence_is_immutable'
      and tgenabled <> 'D'
  ) then
    raise exception 'El trigger de topología inmutable no está activo.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'private.provider_credential_evidence'::regclass
      and tgname = 'provider_credential_evidence_is_immutable'
      and tgenabled <> 'D'
  ) then
    raise exception 'El trigger de credenciales inmutable no está activo.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'private.deployment_identity'::regclass
      and tgname = 'deployment_identity_is_immutable'
      and tgenabled <> 'D'
  ) or not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.organizations'::regclass
      and tgname = 'organizations_match_deployment_region'
      and tgenabled <> 'D'
  ) then
    raise exception 'Los triggers de colocación regional no están activos.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'private.organization_provisioning_records'::regclass
      and tgname = 'organization_provisioning_records_are_immutable'
      and tgenabled <> 'D'
  ) then
    raise exception 'El trigger de provisioning inmutable no está activo.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'private.tenant_isolation_evidence'::regclass
      and tgname = 'tenant_isolation_evidence_is_immutable'
      and tgenabled <> 'D'
  ) then
    raise exception 'El trigger de aislamiento inmutable no está activo.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'private.regional_analytics_runs'::regclass
      and tgname = 'regional_analytics_runs_are_immutable'
      and tgenabled <> 'D'
  ) or not exists (
    select 1 from pg_trigger
    where tgrelid = 'private.regional_portfolio_metrics_monthly'::regclass
      and tgname = 'regional_portfolio_metrics_are_immutable'
      and tgenabled <> 'D'
  ) then
    raise exception 'Los triggers de analítica inmutable no están activos.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.bank_movements'::regclass
      and tgname = 'terminal_bank_movements_are_immutable'
      and tgenabled <> 'D'
  ) then
    raise exception 'El trigger bancario terminal no está activo.';
  end if;
end
$$;

rollback;
