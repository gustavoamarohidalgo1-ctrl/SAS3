# Modelo de datos

<!-- GENERADO — no editar. Regenerar con: npm run generate:data-model -->

Fuente de verdad: `supabase/migrations/` aplicada en orden lexicográfico
(46 migraciones; baseline verificada contra `manifest.json`).
La agrupación por área es heurística a partir del nombre de la tabla; ante
una duda, la migración que crea la tabla es la referencia autoritativa.

Resumen: 70 tablas (53 públicas,
17 privadas) y 53 políticas RLS.

| Área | Tablas | Políticas RLS |
| --- | ---: | ---: |
| Banca e integraciones tributarias | 6 | 6 |
| Suscripciones y planes | 6 | 4 |
| Mensajería y consentimiento | 5 | 6 |
| Tenencia e identidad | 4 | 4 |
| Operación comercial | 3 | 2 |
| Plataforma y evidencia operativa | 30 | 12 |
| Cartera, clientes y cobranza | 16 | 19 |

## Banca e integraciones tributarias

### `public.bank_connections`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `currency` | `text` |
| `provider_key` | `text` |
| `status` | `text` |
| `external_account_ref` | `text` |
| `configured_at` | `timestamptz` |
| `last_synced_at` | `timestamptz` |
| `last_error` | `text` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |

### `public.bank_movements`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `job_id` | `uuid` |
| `connection_id` | `uuid` |
| `provider_key` | `text` |
| `external_id` | `text` |
| `occurred_at` | `timestamptz` |
| `amount` | `numeric(18, 4)` |
| `currency` | `text` |
| `direction` | `text` |
| `reference` | `text` |
| `payload_hash` | `text` |
| `status` | `text` |
| `matched_invoice_id` | `uuid` |
| `reconciled_payment_id` | `uuid` |
| `reviewed_by` | `uuid` |
| `reviewed_at` | `timestamptz` |
| `reconciled_at` | `timestamptz` |
| `ignored_reason` | `text` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |
| `on` | `delete restrict` |
| `on` | `delete restrict` |
| `on` | `delete restrict` |
| `on` | `delete restrict` |

### `public.bank_sync_jobs`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `connection_id` | `uuid` |
| `idempotency_key` | `text` |
| `request_hash` | `text` |
| `date_from` | `date` |
| `date_to` | `date` |
| `status` | `public.bank_sync_status` |
| `available_at` | `timestamptz` |
| `locked_at` | `timestamptz` |
| `locked_by` | `text` |
| `attempts` | `integer` |
| `last_error` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |
| `completed_at` | `timestamptz` |
| `on` | `delete restrict` |

### `public.tax_connections`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `country_code` | `text` |
| `provider_key` | `text` |
| `status` | `text` |
| `external_account_ref` | `text` |
| `configured_at` | `timestamptz` |
| `last_synced_at` | `timestamptz` |
| `last_error` | `text` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |

### `public.tax_documents_staging`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `job_id` | `uuid` |
| `provider_key` | `text` |
| `external_id` | `text` |
| `client_tax_id` | `text` |
| `client_tax_id_normalized` | `text` |
| `number` | `text` |
| `issued_at` | `date` |
| `due_at` | `date` |
| `currency` | `text` |
| `amount` | `numeric(18, 4)` |
| `payload_hash` | `text` |
| `status` | `text` |
| `imported_invoice_id` | `uuid` |
| `reviewed_by` | `uuid` |
| `reviewed_at` | `timestamptz` |
| `rejection_reason` | `text` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |
| `on` | `delete cascade` |
| `on` | `delete restrict` |

### `public.tax_sync_jobs`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `connection_id` | `uuid` |
| `idempotency_key` | `text` |
| `request_hash` | `text` |
| `date_from` | `date` |
| `date_to` | `date` |
| `status` | `public.tax_sync_status` |
| `available_at` | `timestamptz` |
| `locked_at` | `timestamptz` |
| `locked_by` | `text` |
| `attempts` | `integer` |
| `last_error` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |
| `completed_at` | `timestamptz` |
| `on` | `delete restrict` |

## Suscripciones y planes

### `private.subscription_provider_events`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `provider` | `text` |
| `event_id` | `text` |
| `request_hash` | `bytea` |
| `response_body` | `jsonb` |
| `processed_at` | `timestamptz` |

### `private.subscription_provider_references`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `subscription_id` | `uuid` |
| `provider` | `text` |
| `provider_customer_id` | `text` |
| `provider_subscription_id` | `text` |
| `updated_at` | `timestamptz` |

### `public.subscription_plan_catalog`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `plan` | `text` |
| `display_name` | `text` |
| `sort_order` | `smallint` |
| `active` | `boolean` |
| `created_at` | `timestamptz` |

### `public.subscription_plan_entitlements`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `plan` | `text` |
| `entitlement_key` | `text` |
| `entitlement_value` | `jsonb` |

### `public.subscription_plan_prices`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `plan` | `text` |
| `currency` | `text` |
| `monthly_price_minor` | `bigint` |

### `public.subscriptions`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `plan` | `text` |
| `status` | `text` |
| `provider_customer_id` | `text` |
| `provider_subscription_id` | `text` |
| `trial_ends_at` | `timestamptz` |
| `current_period_ends_at` | `timestamptz` |
| `created_at` | `timestamptz` |

## Mensajería y consentimiento

### `public.contact_consent_events`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `client_id` | `uuid` |
| `channel` | `text` |
| `granted` | `boolean` |
| `source` | `text` |
| `evidence_ref` | `text` |
| `command_id` | `text` |
| `recorded_by` | `uuid` |
| `recorded_at` | `timestamptz` |

### `public.message_events`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `client_id` | `uuid` |
| `invoice_id` | `uuid` |
| `direction` | `public.message_direction` |
| `channel` | `text` |
| `provider_message_id` | `text` |
| `idempotency_key` | `text` |
| `request_hash` | `text` |
| `template_name` | `text` |
| `template_language` | `text` |
| `body` | `text` |
| `status` | `public.message_status` |
| `sent_at` | `timestamptz` |
| `available_at` | `timestamptz` |
| `locked_at` | `timestamptz` |
| `locked_by` | `text` |
| `attempts` | `integer` |
| `last_error` | `text` |
| `created_at` | `timestamptz` |

### `public.message_template_drafts`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `name` | `text` |
| `language` | `text` |
| `category` | `text` |
| `body` | `text` |
| `variables` | `text[]` |
| `status` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |

### `public.message_templates`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `provider_key` | `text` |
| `external_id` | `text` |
| `name` | `text` |
| `language` | `text` |
| `status` | `text` |
| `category` | `text` |
| `last_synced_at` | `timestamptz` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |

### `public.whatsapp_connections`

RLS habilitada · 2 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `phone_number_id` | `text` |
| `display_phone` | `text` |
| `status` | `text` |
| `created_at` | `timestamptz` |

## Tenencia e identidad

### `public.country_packs`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `country_code` | `text` |
| `name` | `text` |
| `default_currency` | `text` |
| `default_locale` | `text` |
| `default_timezone` | `text` |
| `tax_id_label` | `text` |
| `tax_provider` | `text` |
| `data_region` | `text` |
| `enabled` | `boolean` |
| `config` | `jsonb` |
| `created_at` | `timestamptz` |

### `public.organization_invitations`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `email` | `text` |
| `role` | `public.member_role` |
| `token_hash` | `text` |
| `invited_by` | `uuid` |
| `expires_at` | `timestamptz` |
| `accepted_at` | `timestamptz` |
| `revoked_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.organizations`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `name` | `text` |
| `country_code` | `text` |
| `tax_id` | `text` |
| `currency` | `text` |
| `timezone` | `text` |
| `data_region` | `text` |
| `retention_days` | `integer` |
| `quiet_hours_start` | `time` |
| `quiet_hours_end` | `time` |
| `created_at` | `timestamptz` |

### `public.profiles`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `full_name` | `text` |
| `role` | `public.member_role` |
| `created_at` | `timestamptz` |

## Operación comercial

### `public.sales_orders`

RLS habilitada · 0 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `client_id` | `uuid` |
| `salesperson_id` | `uuid` |
| `number` | `text` |
| `amount` | `numeric(18, 4)` |
| `currency` | `text` |
| `status` | `text` |
| `rationale` | `text` |
| `reviewed_by` | `uuid` |
| `reviewed_at` | `timestamptz` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |
| `on` | `delete restrict` |

### `public.strategic_goals`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `key` | `text` |
| `label` | `text` |
| `target_value` | `numeric(20, 2)` |
| `target_year` | `integer` |
| `unit` | `text` |
| `definition` | `text` |
| `created_at` | `timestamptz` |

### `public.strategic_snapshots`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `goal_id` | `uuid` |
| `value` | `numeric(20, 2)` |
| `measured_at` | `date` |
| `evidence_url` | `text` |
| `note` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

## Plataforma y evidencia operativa

### `private.api_client_secrets`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `api_client_id` | `uuid` |
| `secret_hash` | `bytea` |
| `rotated_at` | `timestamptz` |

### `private.api_request_buckets`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `api_client_id` | `uuid` |
| `bucket_start` | `timestamptz` |
| `shard` | `smallint` |
| `request_count` | `integer` |

### `private.api_slo_windows`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `source` | `text` |
| `probe_country_code` | `text` |
| `deployment_region` | `text` |
| `resource` | `text` |
| `authentication_type` | `text` |
| `window_start` | `timestamptz` |
| `window_end` | `timestamptz` |
| `request_count` | `bigint` |
| `success_count` | `bigint` |
| `rejected_count` | `bigint` |
| `server_error_count` | `bigint` |
| `timeout_count` | `bigint` |
| `p50_ms` | `numeric(10, 2)` |
| `p95_ms` | `numeric(10, 2)` |
| `p99_ms` | `numeric(10, 2)` |
| `evidence_url` | `text` |
| `observed_at` | `timestamptz` |

### `private.client_telemetry_rate_limits`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `actor_id` | `uuid` |
| `window_started_at` | `timestamptz` |
| `request_count` | `integer` |
| `updated_at` | `timestamptz` |

### `private.deployment_identity`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `singleton` | `boolean` |
| `environment` | `text` |
| `data_region` | `text` |
| `deployment_id` | `text` |
| `configured_at` | `timestamptz` |

### `private.dr_drill_evidence`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `source` | `text` |
| `environment` | `text` |
| `data_region` | `text` |
| `recovery_mode` | `text` |
| `incident_at` | `timestamptz` |
| `recovery_point_at` | `timestamptz` |
| `recovery_started_at` | `timestamptz` |
| `service_validated_at` | `timestamptz` |
| `rto_seconds` | `numeric(12, 3)` |
| `rpo_seconds` | `numeric(12, 3)` |
| `backup_encrypted` | `boolean` |
| `integrity_verified` | `boolean` |
| `isolation_verified` | `boolean` |
| `application_smoke_verified` | `boolean` |
| `dataset_organization_count` | `bigint` |
| `dataset_invoice_count` | `bigint` |
| `evidence_url` | `text` |
| `observed_at` | `timestamptz` |

### `private.infrastructure_topology_evidence`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `source` | `text` |
| `environment` | `text` |
| `data_region` | `text` |
| `attestation_id` | `text` |
| `topology_digest` | `text` |
| `compute_provider` | `text` |
| `database_provider` | `text` |
| `api_zone_count` | `integer` |
| `database_zone_count` | `integer` |
| `load_balancer_health_verified` | `boolean` |
| `database_ha_verified` | `boolean` |
| `pitr_enabled` | `boolean` |
| `backups_encrypted` | `boolean` |
| `private_networking_enabled` | `boolean` |
| `secrets_region_scoped` | `boolean` |
| `data_residency_verified` | `boolean` |
| `evidence_url` | `text` |
| `observed_at` | `timestamptz` |

### `private.organization_provisioning_records`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `idempotency_key` | `text` |
| `request_hash` | `text` |
| `organization_id` | `uuid` |
| `country_code` | `text` |
| `data_region` | `text` |
| `created_at` | `timestamptz` |

### `private.provider_credential_evidence`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `source` | `text` |
| `environment` | `text` |
| `data_region` | `text` |
| `attestation_id` | `text` |
| `evidence_digest` | `text` |
| `broker_provider` | `text` |
| `key_store_provider` | `text` |
| `workload_identity_provider` | `text` |
| `broker_region_scoped` | `boolean` |
| `workload_identity_verified` | `boolean` |
| `cross_organization_denied` | `boolean` |
| `cross_region_denied` | `boolean` |
| `previous_version_revoked` | `boolean` |
| `audit_redaction_verified` | `boolean` |
| `bank_previous_version_sha256` | `text` |
| `bank_active_version_sha256` | `text` |
| `bank_rotated_at` | `timestamptz` |
| `bank_active_expires_at` | `timestamptz` |
| `tax_previous_version_sha256` | `text` |
| `tax_active_version_sha256` | `text` |
| `tax_rotated_at` | `timestamptz` |
| `tax_active_expires_at` | `timestamptz` |
| `evidence_url` | `text` |
| `observed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `private.regional_analytics_runs`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `month_start` | `date` |
| `policy_version` | `text` |
| `candidate_cohort_count` | `integer` |
| `published_cohort_count` | `integer` |
| `suppressed_cohort_count` | `integer` |
| `source_digest` | `text` |
| `generated_at` | `timestamptz` |

### `private.regional_portfolio_metrics_monthly`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `run_id` | `uuid` |
| `month_start` | `date` |
| `country_code` | `text` |
| `currency` | `text` |
| `organization_count_bucket` | `integer` |
| `invoice_count_bucket` | `bigint` |
| `overdue_invoice_count_bucket` | `bigint` |
| `original_amount_bucket` | `numeric(22, 4)` |
| `outstanding_amount_bucket` | `numeric(22, 4)` |
| `max_organization_share_bucket_bps` | `integer` |
| `published_at` | `timestamptz` |

### `private.release_evidence`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `source` | `text` |
| `environment` | `text` |
| `data_region` | `text` |
| `release_id` | `text` |
| `previous_artifact_digest` | `text` |
| `candidate_artifact_digest` | `text` |
| `deployment_strategy` | `text` |
| `migration_mode` | `text` |
| `probe_started_at` | `timestamptz` |
| `deployment_started_at` | `timestamptz` |
| `deployment_completed_at` | `timestamptz` |
| `probe_ended_at` | `timestamptz` |
| `probe_seconds` | `numeric(12, 3)` |
| `request_count` | `bigint` |
| `successful_request_count` | `bigint` |
| `failed_request_count` | `bigint` |
| `availability_percent` | `numeric(8, 5)` |
| `p50_ms` | `numeric(10, 2)` |
| `p95_ms` | `numeric(10, 2)` |
| `p99_ms` | `numeric(10, 2)` |
| `interruption_seconds` | `numeric(12, 3)` |
| `max_consecutive_failures` | `integer` |
| `smoke_verified` | `boolean` |
| `backward_compatibility_verified` | `boolean` |
| `rollback_verified` | `boolean` |
| `evidence_url` | `text` |
| `observed_at` | `timestamptz` |

### `private.tenant_isolation_evidence`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `source` | `text` |
| `environment` | `text` |
| `data_region` | `text` |
| `assessment_id` | `text` |
| `policy_digest` | `text` |
| `rls_table_count` | `integer` |
| `tested_table_count` | `integer` |
| `tested_rpc_count` | `integer` |
| `tenant_pair_count` | `integer` |
| `unauthorized_read_count` | `bigint` |
| `unauthorized_write_count` | `bigint` |
| `unauthorized_financial_mutation_count` | `bigint` |
| `privileged_bypass_reviewed` | `boolean` |
| `api_tenant_selector_rejected` | `boolean` |
| `evidence_url` | `text` |
| `observed_at` | `timestamptz` |

### `private.web_vital_hourly_buckets`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `hour_started_at` | `timestamptz` |
| `deployment_region` | `text` |
| `release_id` | `text` |
| `capability` | `text` |
| `metric_name` | `text` |
| `value_bucket` | `numeric` |
| `sample_count` | `bigint` |

### `public.activation_events_daily`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `day` | `date` |
| `event_name` | `text` |
| `capability` | `text` |
| `event_count` | `integer` |
| `updated_at` | `timestamptz` |

### `public.api_clients`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `actor_id` | `uuid` |
| `name` | `text` |
| `environment` | `text` |
| `contact_name` | `text` |
| `contact_email` | `text` |
| `key_prefix` | `text` |
| `scopes` | `public.api_scope[]` |
| `requests_per_minute` | `integer` |
| `expires_at` | `timestamptz` |
| `revoked_at` | `timestamptz` |
| `last_used_at` | `timestamptz` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |

### `public.audit_events`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `actor_id` | `uuid` |
| `entity_type` | `text` |
| `entity_id` | `uuid` |
| `action` | `text` |
| `metadata` | `jsonb` |
| `created_at` | `timestamptz` |

### `public.event_metrics_hourly`

RLS habilitada · 0 políticas

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
| `bucket_at` | `timestamptz` |
| `event_type` | `text` |
| `event_version` | `integer` |
| `event_count` | `bigint` |
| `updated_at` | `timestamptz` |

### `public.feature_flags`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `key` | `text` |
| `enabled` | `boolean` |
| `config` | `jsonb` |
| `starts_at` | `timestamptz` |
| `ends_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.idempotency_keys`

RLS habilitada · 0 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `key` | `text` |
| `operation` | `text` |
| `request_hash` | `text` |
| `response_status` | `integer` |
| `response_body` | `jsonb` |
| `locked_at` | `timestamptz` |
| `completed_at` | `timestamptz` |
| `expires_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.outbox_consumers`

RLS habilitada · 0 políticas

| Columna | Tipo |
| --- | --- |
| `name` | `text` |
| `event_types` | `text[]` |
| `enabled` | `boolean` |
| `max_attempts` | `integer` |
| `created_at` | `timestamptz` |

### `public.outbox_deliveries`

RLS habilitada · 0 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `event_id` | `uuid` |
| `consumer_name` | `text` |
| `status` | `public.outbox_delivery_status` |
| `available_at` | `timestamptz` |
| `locked_at` | `timestamptz` |
| `locked_by` | `text` |
| `attempts` | `integer` |
| `delivered_at` | `timestamptz` |
| `last_error` | `text` |
| `created_at` | `timestamptz` |

### `public.outbox_events`

RLS habilitada · 0 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `aggregate_type` | `text` |
| `aggregate_id` | `uuid` |
| `event_type` | `text` |
| `event_version` | `integer` |
| `payload` | `jsonb` |
| `occurred_at` | `timestamptz` |
| `available_at` | `timestamptz` |
| `published_at` | `timestamptz` |
| `locked_at` | `timestamptz` |
| `locked_by` | `text` |
| `attempts` | `integer` |
| `last_error` | `text` |

### `public.portal_rate_limits`

RLS habilitada · 0 políticas

| Columna | Tipo |
| --- | --- |
| `fingerprint_hash` | `text` |
| `bucket_started_at` | `timestamptz` |
| `attempts` | `integer` |

### `public.portal_sessions`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `client_id` | `uuid` |
| `payment_link_id` | `uuid` |
| `on` | `delete cascade` |
| `session_hash` | `text` |
| `expires_at` | `timestamptz` |
| `last_accessed_at` | `timestamptz` |
| `revoked_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.privacy_incidents`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `detected_by` | `uuid` |
| `detected_at` | `timestamptz` |
| `notification_due_at` | `timestamptz` |
| `summary` | `text` |
| `affected_subjects` | `integer` |
| `status` | `text` |
| `reported_to_anpd_at` | `timestamptz` |
| `notified_subjects_at` | `timestamptz` |
| `containment_note` | `text` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |

### `public.privacy_requests`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `requested_by` | `uuid` |
| `request_type` | `text` |
| `status` | `text` |
| `due_at` | `timestamptz` |
| `completed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.retention_runs`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `policy_version` | `integer` |
| `run_date` | `date` |
| `cutoff_at` | `timestamptz` |
| `status` | `text` |
| `clients_anonymized` | `integer` |
| `contacts_deleted` | `integer` |
| `messages_scrubbed` | `integer` |
| `payment_links_deleted` | `integer` |
| `idempotency_keys_deleted` | `integer` |
| `tax_documents_deleted` | `integer` |
| `started_at` | `timestamptz` |
| `completed_at` | `timestamptz` |

### `public.secure_documents`

RLS habilitada · 2 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `client_id` | `uuid` |
| `invoice_id` | `uuid` |
| `kind` | `text` |
| `file_name` | `text` |
| `storage_path` | `text` |
| `status` | `text` |
| `expires_at` | `timestamptz` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.workspace_notification_states`

RLS habilitada · 2 políticas

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `user_id` | `uuid` |
| `notification_key` | `text` |
| `read_at` | `timestamptz` |
| `dismissed_at` | `timestamptz` |
| `snoozed_until` | `timestamptz` |
| `updated_at` | `timestamptz` |

## Cartera, clientes y cobranza

### `private.portfolio_import_payloads`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `job_id` | `uuid` |
| `on` | `delete cascade` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `currency` | `text` |
| `payload` | `jsonb` |
| `created_at` | `timestamptz` |

### `public.automation_runs`

RLS habilitada · 0 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `started_at` | `timestamptz` |
| `completed_at` | `timestamptz` |
| `status` | `text` |
| `requested_batch_size` | `integer` |
| `tasks_created` | `integer` |
| `messages_queued` | `integer` |
| `actions_skipped` | `integer` |
| `organizations_processed` | `integer` |
| `metadata` | `jsonb` |

### `public.client_activity_events`

RLS habilitada · 0 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `client_id` | `uuid` |
| `event_type` | `text` |
| `entity_type` | `text` |
| `entity_id` | `uuid` |
| `title` | `text` |
| `detail` | `text` |
| `actor_id` | `uuid` |
| `occurred_at` | `timestamptz` |

### `public.client_contacts`

RLS habilitada · 2 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `client_id` | `uuid` |
| `name` | `text` |
| `phone` | `text` |
| `email` | `text` |
| `is_primary` | `boolean` |
| `whatsapp_opt_in_at` | `timestamptz` |
| `do_not_contact` | `boolean` |
| `created_at` | `timestamptz` |

### `public.clients`

RLS habilitada · 3 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `legal_name` | `text` |
| `tax_id` | `text` |
| `tax_id_normalized` | `text` |
| `contact_name` | `text` |
| `phone` | `text` |
| `email` | `text` |
| `whatsapp_opt_in_at` | `timestamptz` |
| `do_not_contact` | `boolean` |
| `credit_limit` | `numeric(18, 4)` |
| `credit_currency` | `text` |
| `risk` | `public.risk_level` |
| `salesperson_id` | `uuid` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |
| `deleted_at` | `timestamptz` |

### `public.collection_rules`

RLS habilitada · 2 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `name` | `text` |
| `offset_days` | `integer` |
| `channel` | `text` |
| `template_name` | `text` |
| `active` | `boolean` |
| `require_human_approval` | `boolean` |
| `created_at` | `timestamptz` |

### `public.collection_tasks`

RLS habilitada · 2 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `invoice_id` | `uuid` |
| `assigned_to` | `uuid` |
| `title` | `text` |
| `priority` | `text` |
| `due_at` | `timestamptz` |
| `completed_at` | `timestamptz` |
| `outcome` | `text` |
| `created_at` | `timestamptz` |

### `public.credit_evaluations`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `client_id` | `uuid` |
| `requested_amount` | `numeric(18, 4)` |
| `available_credit` | `numeric(18, 4)` |
| `currency` | `text` |
| `risk` | `public.risk_level` |
| `decision` | `text` |
| `rationale` | `text` |
| `decided_by` | `uuid` |
| `created_at` | `timestamptz` |
| `on` | `delete restrict` |

### `public.invoice_disputes`

RLS habilitada · 2 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `invoice_id` | `uuid` |
| `reason` | `text` |
| `status` | `text` |
| `assigned_to` | `uuid` |
| `resolved_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.invoices`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `client_id` | `uuid` |
| `number` | `text` |
| `issued_at` | `date` |
| `due_at` | `date` |
| `currency` | `text` |
| `original_amount` | `numeric(18, 4)` |
| `outstanding_amount` | `numeric(18, 4)` |
| `status` | `public.invoice_status` |
| `source_kind` | `text` |
| `source_provider` | `text` |
| `source_external_id` | `text` |
| `external_id` | `text` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |
| `deleted_at` | `timestamptz` |
| `on` | `delete restrict` |

### `public.payment_links`

RLS habilitada · 2 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `client_id` | `uuid` |
| `token_hash` | `text` |
| `expires_at` | `timestamptz` |
| `revoked_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.payment_promises`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `invoice_id` | `uuid` |
| `promised_for` | `date` |
| `promised_amount` | `numeric(18, 4)` |
| `currency` | `text` |
| `note` | `text` |
| `kept` | `boolean` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |
| `on` | `delete cascade` |

### `public.payment_reversals`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `payment_id` | `uuid` |
| `invoice_id` | `uuid` |
| `currency` | `text` |
| `amount` | `numeric(18, 4)` |
| `reason` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.payments`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `invoice_id` | `uuid` |
| `idempotency_key` | `text` |
| `currency` | `text` |
| `amount` | `numeric(18, 4)` |
| `paid_at` | `timestamptz` |
| `method` | `text` |
| `reference` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |
| `on` | `delete restrict` |

### `public.portfolio_import_job_errors`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `job_id` | `uuid` |
| `on` | `delete cascade` |
| `row_number` | `integer` |
| `code` | `text` |
| `detail` | `text` |
| `created_at` | `timestamptz` |

### `public.portfolio_import_jobs`

RLS habilitada · 0 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `on` | `delete cascade` |
| `file_name` | `text` |
| `status` | `text` |
| `total_rows` | `integer` |
| `processed_rows` | `integer` |
| `imported_rows` | `integer` |
| `failed_rows` | `integer` |
| `currency` | `text` |
| `payload` | `jsonb` |
| `idempotency_key` | `text` |
| `worker_id` | `text` |
| `locked_until` | `timestamptz` |
| `attempts` | `integer` |
| `last_error` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |
