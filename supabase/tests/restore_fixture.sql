\set ON_ERROR_STOP on

insert into auth.users (id)
values ('30000000-0000-0000-0000-000000000001');

insert into public.organizations
  (id, name, country_code, tax_id, currency, timezone)
values
  ('30000000-0000-0000-0000-000000000030', 'Restore Drill', 'PE',
   '20333333333', 'PEN', 'America/Lima');

insert into public.profiles (id, organization_id, full_name, role)
values (
  '30000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000030',
  'Restore owner',
  'owner'
);

insert into public.clients
  (id, organization_id, legal_name, tax_id, credit_limit, credit_currency)
values
  ('30000000-0000-0000-0000-000000000300',
   '30000000-0000-0000-0000-000000000030',
   'Cliente Restore', '20533333333', 10000, 'PEN');

insert into public.invoices
  (id, organization_id, client_id, number, issued_at, due_at, currency,
   original_amount, outstanding_amount)
values
  ('30000000-0000-0000-0000-000000003000',
   '30000000-0000-0000-0000-000000000030',
   '30000000-0000-0000-0000-000000000300',
   'RESTORE-001', '2026-07-01', '2026-07-31', 'PEN', 1000, 1000);

insert into public.payments
  (id, organization_id, invoice_id, idempotency_key, currency, amount,
   paid_at, method)
values
  ('30000000-0000-0000-0000-000000004000',
   '30000000-0000-0000-0000-000000000030',
   '30000000-0000-0000-0000-000000003000',
   'restore-payment-001', 'PEN', 250, now(), 'transfer');

insert into public.audit_events
  (organization_id, entity_type, entity_id, action, metadata)
values
  ('30000000-0000-0000-0000-000000000030', 'restore_drill',
   '30000000-0000-0000-0000-000000004000', 'fixture_created',
   '{"purpose":"restore-verification"}'::jsonb);

insert into public.outbox_events
  (id, organization_id, aggregate_type, aggregate_id, event_type,
   event_version, payload)
values
  ('30000000-0000-0000-0000-000000005000',
   '30000000-0000-0000-0000-000000000030', 'payment',
   '30000000-0000-0000-0000-000000004000', 'restore.fixture-created', 1,
   '{"purpose":"restore-verification"}'::jsonb);

insert into public.api_clients (
  id, organization_id, actor_id, name, environment, contact_name,
  contact_email, key_prefix, scopes,
  requests_per_minute, expires_at, created_by
)
values (
  '30000000-0000-0000-0000-000000009000',
  '30000000-0000-0000-0000-000000000030',
  '30000000-0000-0000-0000-000000000001',
  'Restore API client',
  'sandbox',
  'Restore operator',
  'restore@example.test',
  'cc_live_300000000000',
  array['portfolio:read']::public.api_scope[],
  120,
  clock_timestamp() + interval '30 days',
  '30000000-0000-0000-0000-000000000001'
);
insert into private.api_client_secrets (api_client_id, secret_hash)
values (
  '30000000-0000-0000-0000-000000009000',
  digest(
    'cc_live_300000000000_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'sha256'
  )
);
insert into private.api_request_buckets
  (api_client_id, bucket_start, request_count)
values (
  '30000000-0000-0000-0000-000000009000',
  date_trunc('minute', clock_timestamp() - interval '1 day'),
  7
);

insert into private.api_slo_windows (
  source, probe_country_code, deployment_region, resource,
  authentication_type, window_start, window_end, request_count,
  success_count, rejected_count, server_error_count, timeout_count,
  p50_ms, p95_ms, p99_ms, evidence_url
)
values (
  'restore-synthetic',
  'PE',
  'south-america-west',
  'portfolio',
  'api_key',
  date_trunc('minute', clock_timestamp()) - interval '10 minutes',
  date_trunc('minute', clock_timestamp()) - interval '5 minutes',
  100,
  100,
  0,
  0,
  0,
  10,
  20,
  30,
  'ci://restore/slo-window'
);

insert into private.dr_drill_evidence (
  source, environment, data_region, recovery_mode, incident_at,
  recovery_point_at, recovery_started_at, service_validated_at,
  backup_encrypted, integrity_verified, isolation_verified,
  application_smoke_verified, dataset_organization_count,
  dataset_invoice_count, evidence_url
)
values (
  'restore-fixture',
  'ci',
  'south-america-west',
  'logical_dump',
  date_trunc('minute', clock_timestamp()) - interval '10 minutes',
  date_trunc('minute', clock_timestamp()) - interval '10 minutes',
  date_trunc('minute', clock_timestamp()) - interval '10 minutes',
  date_trunc('minute', clock_timestamp()) - interval '8 minutes',
  false,
  true,
  true,
  true,
  1,
  1,
  'ci://restore/dr-evidence'
);

insert into private.release_evidence (
  source, environment, data_region, release_id,
  previous_artifact_digest, candidate_artifact_digest,
  deployment_strategy, migration_mode, probe_started_at,
  deployment_started_at, deployment_completed_at, probe_ended_at,
  request_count, successful_request_count, failed_request_count,
  p50_ms, p95_ms, p99_ms, interruption_seconds,
  max_consecutive_failures, smoke_verified,
  backward_compatibility_verified, rollback_verified, evidence_url
)
values (
  'restore-release-fixture', 'ci', 'south-america-west',
  'restore-release-v1', repeat('e', 64), repeat('f', 64),
  'blue_green', 'expand',
  clock_timestamp() - interval '10 minutes',
  clock_timestamp() - interval '8 minutes',
  clock_timestamp() - interval '6 minutes',
  clock_timestamp() - interval '4 minutes',
  100, 100, 0, 10, 20, 30, 0, 0, true, true, true,
  'ci://restore/release-evidence'
);

insert into private.infrastructure_topology_evidence (
  source, environment, data_region, attestation_id, topology_digest,
  compute_provider, database_provider, api_zone_count, database_zone_count,
  load_balancer_health_verified, database_ha_verified, pitr_enabled,
  backups_encrypted, private_networking_enabled, secrets_region_scoped,
  data_residency_verified, evidence_url
)
values (
  'restore-topology-fixture', 'production', 'south-america-west',
  'restore-topology-v1', repeat('9', 64), 'compute-port-v1',
  'database-port-v1', 2, 2, true, true, true, true, true, true, true,
  'ci://restore/topology-evidence'
);

insert into private.provider_credential_evidence (
  source, environment, data_region, attestation_id, evidence_digest,
  broker_provider, key_store_provider, workload_identity_provider,
  broker_region_scoped, workload_identity_verified,
  cross_organization_denied, cross_region_denied,
  previous_version_revoked, audit_redaction_verified,
  bank_previous_version_sha256, bank_active_version_sha256,
  bank_rotated_at, bank_active_expires_at,
  tax_previous_version_sha256, tax_active_version_sha256,
  tax_rotated_at, tax_active_expires_at, evidence_url, observed_at
)
values (
  'restore-credential-fixture', 'production', 'south-america-west',
  'restore-credential-v1', repeat('6', 64),
  'broker-port-v1', 'regional-kms-v1', 'oidc-workload-v1',
  true, true, true, true, true, true,
  repeat('1', 64), repeat('2', 64),
  clock_timestamp() - interval '1 hour',
  clock_timestamp() + interval '1 hour',
  repeat('3', 64), repeat('4', 64),
  clock_timestamp() - interval '1 hour',
  clock_timestamp() + interval '1 hour',
  'ci://restore/provider-credentials', clock_timestamp()
);

insert into private.tenant_isolation_evidence (
  source, environment, data_region, assessment_id, policy_digest,
  rls_table_count, tested_table_count, tested_rpc_count, tenant_pair_count,
  unauthorized_read_count, unauthorized_write_count,
  unauthorized_financial_mutation_count, privileged_bypass_reviewed,
  api_tenant_selector_rejected, evidence_url
)
values (
  'restore-isolation-fixture', 'production', 'south-america-west',
  'restore-isolation-v1', repeat('8', 64),
  33, 33, 12, 2, 0, 0, 0, true, true,
  'ci://restore/tenant-isolation-evidence'
);

insert into private.regional_analytics_runs (
  id, month_start, policy_version, candidate_cohort_count,
  published_cohort_count, suppressed_cohort_count, source_digest
)
values (
  '30000000-0000-0000-0000-000000009100',
  (date_trunc('month', current_date) - interval '3 months')::date,
  'regional-k20-v1', 1, 1, 0, repeat('7', 64)
);

insert into private.regional_portfolio_metrics_monthly (
  id, run_id, month_start, country_code, currency,
  organization_count_bucket, invoice_count_bucket,
  overdue_invoice_count_bucket, original_amount_bucket,
  outstanding_amount_bucket, max_organization_share_bucket_bps
)
values (
  '30000000-0000-0000-0000-000000009200',
  '30000000-0000-0000-0000-000000009100',
  (date_trunc('month', current_date) - interval '3 months')::date,
  'PE', 'PEN', 20, 100, 100, 100000, 60000, 500
);

insert into public.bank_connections
  (id, organization_id, currency, provider_key, status, configured_at)
values
  ('30000000-0000-0000-0000-000000006000',
   '30000000-0000-0000-0000-000000000030',
   'PEN', 'bank-open-finance-v1', 'active', now());

insert into public.bank_sync_jobs
  (id, organization_id, connection_id, idempotency_key, request_hash,
   date_from, date_to, status, completed_at)
values
  ('30000000-0000-0000-0000-000000007000',
   '30000000-0000-0000-0000-000000000030',
   '30000000-0000-0000-0000-000000006000',
   'restore-bank-sync-001', repeat('c', 64),
   '2026-07-01', '2026-07-31', 'completed', now());

insert into public.bank_movements
  (id, organization_id, job_id, connection_id, provider_key, external_id,
   occurred_at, amount, currency, direction, reference, payload_hash)
values
  ('30000000-0000-0000-0000-000000008000',
   '30000000-0000-0000-0000-000000000030',
   '30000000-0000-0000-0000-000000007000',
   '30000000-0000-0000-0000-000000006000',
   'bank-open-finance-v1', 'restore-movement-001',
   '2026-07-27T15:00:00Z', 750, 'PEN', 'credit',
   'Restore verification', repeat('d', 64));

set role service_role;
select public.configure_deployment_identity(
  'ci', 'south-america-west', 'restore-south-v1'
);
reset role;

insert into auth.users (id)
values ('30000000-0000-0000-0000-000000009500');

set role service_role;
select public.provision_organization(
  'restore-provision-0001',
  'Empresa Provisionada Restore',
  'PE',
  '20-555-555-555',
  '30000000-0000-0000-0000-000000009500',
  'Propietaria Restore'
);
reset role;
