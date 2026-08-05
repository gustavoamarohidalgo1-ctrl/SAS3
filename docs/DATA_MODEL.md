# Modelo de datos

<!-- GENERADO — no editar. Regenerar con: npm run generate:data-model -->

Fuente de verdad: `supabase/migrations/` aplicada en orden lexicográfico
(54 migraciones; baseline verificada contra `manifest.json`).
La agrupación por área es heurística a partir del nombre de la tabla; ante
una duda, la migración que crea la tabla es la referencia autoritativa.

Resumen: 179 tablas (162 públicas,
17 privadas) y 161 políticas RLS.

| Área | Tablas | Políticas RLS |
| --- | ---: | ---: |
| Banca e integraciones tributarias | 6 | 6 |
| Suscripciones y planes | 8 | 6 |
| Mensajería y consentimiento | 5 | 6 |
| Tenencia e identidad | 8 | 8 |
| Operación comercial | 6 | 5 |
| Plataforma y evidencia operativa | 111 | 93 |
| Cartera, clientes y cobranza | 35 | 37 |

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

### `public.governed_webhook_subscriptions`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `name` | `text` |
| `credential_reference` | `text` |
| `endpoint_reference` | `text` |
| `event_types` | `text[]` |
| `signing_key_reference` | `text` |
| `status` | `text` |
| `consecutive_failures` | `integer` |
| `last_delivery_at` | `timestamptz` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.push_subscription_references`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `profile_id` | `uuid` |
| `provider_reference` | `text` |
| `endpoint_hash` | `text` |
| `device_label` | `text` |
| `status` | `text` |
| `last_confirmed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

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

### `public.accessibility_preference_profiles`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
| `profile_id` | `uuid` |
| `mode` | `text` |
| `font_scale` | `smallint` |
| `high_contrast` | `boolean` |
| `reduced_motion` | `boolean` |
| `enhanced_focus` | `boolean` |
| `dyslexia_friendly` | `boolean` |
| `screen_reader_optimization` | `boolean` |
| `updated_at` | `timestamptz` |

### `public.country_capability_profiles`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `country_code` | `text` |
| `version` | `integer` |
| `configuration` | `jsonb` |
| `legal_evidence_reference` | `text` |
| `status` | `text` |
| `requested_by` | `uuid` |
| `approved_by` | `uuid` |
| `created_at` | `timestamptz` |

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

### `public.fiscal_calendar_profiles`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `name` | `text` |
| `starts_month` | `smallint` |
| `close_day` | `smallint` |
| `timezone` | `text` |
| `currency` | `text` |
| `status` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.organization_invitations`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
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

### `public.role_workspace_profiles`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `role_key` | `text` |
| `capabilities` | `jsonb` |
| `default_capability` | `text` |
| `layout` | `jsonb` |
| `created_by` | `uuid` |
| `updated_at` | `timestamptz` |

## Operación comercial

### `public.sales_orders`

RLS habilitada · 0 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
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

### `public.strategic_alerts`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `alert_type` | `text` |
| `severity` | `text` |
| `entity_type` | `text` |
| `entity_id` | `uuid` |
| `title` | `text` |
| `detail` | `text` |
| `deduplication_key` | `text` |
| `status` | `text` |
| `detected_at` | `timestamptz` |
| `acknowledged_by` | `uuid` |
| `acknowledged_at` | `timestamptz` |
| `resolved_at` | `timestamptz` |

### `public.strategic_case_events`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `case_id` | `uuid` |
| `event_type` | `text` |
| `detail` | `jsonb` |
| `actor_id` | `uuid` |
| `provider_reference` | `text` |
| `occurred_at` | `timestamptz` |

### `public.strategic_case_files`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `client_id` | `uuid` |
| `case_type` | `text` |
| `title` | `text` |
| `status` | `text` |
| `risk_score` | `smallint` |
| `participants` | `jsonb` |
| `evidence_links` | `jsonb` |
| `assigned_to` | `uuid` |
| `sla_due_at` | `timestamptz` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |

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

### `public.accessibility_audit_runs`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `route` | `text` |
| `standard` | `text` |
| `assistive_technology` | `text` |
| `environment` | `text` |
| `release_id` | `text` |
| `status` | `text` |
| `violations` | `jsonb` |
| `evidence_reference` | `text` |
| `evidence_sha256` | `text` |
| `requested_by` | `uuid` |
| `completed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.accounting_close_tasks`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `period_id` | `uuid` |
| `task_key` | `text` |
| `title` | `text` |
| `blocking` | `boolean` |
| `status` | `text` |
| `evidence_reference` | `text` |
| `completed_by` | `uuid` |
| `completed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.accounting_period_reopen_requests`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `period_id` | `uuid` |
| `reason` | `text` |
| `status` | `text` |
| `requested_by` | `uuid` |
| `decided_by` | `uuid` |
| `decided_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.accounting_periods`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `starts_on` | `date` |
| `ends_on` | `date` |
| `status` | `text` |
| `ledger_root_hash` | `text` |
| `closed_by` | `uuid` |
| `closed_at` | `timestamptz` |
| `reopened_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.activation_events_daily`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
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

### `public.audit_chain_anchors`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `chain_sequence` | `bigint` |
| `root_hash` | `text` |
| `external_reference` | `text` |
| `anchored_by` | `uuid` |
| `anchored_at` | `timestamptz` |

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

### `public.automation_decision_explanations`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `decision_type` | `text` |
| `entity_type` | `text` |
| `entity_id` | `uuid` |
| `recommendation` | `text` |
| `evidence` | `jsonb` |
| `policy_references` | `text[]` |
| `model_version` | `text` |
| `confidence` | `numeric(6,5)` |
| `human_review_required` | `boolean` |
| `reviewed_by` | `uuid` |
| `reviewed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.capability_activation_runs`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `capability_key` | `text` |
| `provider_key` | `text` |
| `environment` | `text` |
| `checklist` | `jsonb` |
| `required_evidence` | `jsonb` |
| `status` | `text` |
| `credential_reference` | `text` |
| `requested_by` | `uuid` |
| `approved_by` | `uuid` |
| `evidence_reference` | `text` |
| `evidence_sha256` | `text` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |

### `public.chargeback_evidence`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `chargeback_id` | `uuid` |
| `evidence_type` | `text` |
| `object_path` | `text` |
| `sha256` | `text` |
| `submitted_to_provider_at` | `timestamptz` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.cold_storage_batches`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `data_class` | `text` |
| `range_started_on` | `date` |
| `range_ended_on` | `date` |
| `reason` | `text` |
| `status` | `text` |
| `object_reference` | `text` |
| `manifest_sha256` | `text` |
| `requested_by` | `uuid` |
| `approved_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.communication_artifacts`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `client_id` | `uuid` |
| `case_id` | `uuid` |
| `artifact_type` | `text` |
| `provider_reference` | `text` |
| `redacted_summary` | `text` |
| `object_reference` | `text` |
| `artifact_sha256` | `text` |
| `consent_reference` | `text` |
| `status` | `text` |
| `occurred_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.communication_connector_references`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `connector_type` | `text` |
| `provider_key` | `text` |
| `provider_reference` | `text` |
| `credential_reference` | `text` |
| `capabilities` | `text[]` |
| `status` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.communication_quality_reviews`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `artifact_id` | `uuid` |
| `clarity_score` | `smallint` |
| `tone_score` | `smallint` |
| `compliance_score` | `smallint` |
| `findings` | `jsonb` |
| `human_review_required` | `boolean` |
| `reviewed_by` | `uuid` |
| `reviewed_at` | `timestamptz` |
| `model_version` | `text` |
| `created_at` | `timestamptz` |

### `public.conditional_access_policies`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `name` | `text` |
| `allowed_countries` | `text[]` |
| `denied_countries` | `text[]` |
| `minimum_device_trust` | `text` |
| `require_aal2` | `boolean` |
| `risk_threshold` | `smallint` |
| `status` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.contact_guardrail_policies`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
| `max_contacts_per_seven_days` | `smallint` |
| `cooldown_hours` | `smallint` |
| `quiet_hours_start` | `time` |
| `quiet_hours_end` | `time` |
| `respect_disputes` | `boolean` |
| `respect_vulnerability` | `boolean` |
| `preferred_channel_learning` | `boolean` |
| `updated_by` | `uuid` |
| `updated_at` | `timestamptz` |

### `public.customer_experience_feedback`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `client_id` | `uuid` |
| `interaction_reference` | `text` |
| `score` | `smallint` |
| `friction_reasons` | `text[]` |
| `comment` | `text` |
| `channel` | `text` |
| `created_at` | `timestamptz` |

### `public.data_classification_policies`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `name` | `text` |
| `entity_types` | `text[]` |
| `classification` | `text` |
| `detection_rules` | `jsonb` |
| `handling_rules` | `jsonb` |
| `status` | `text` |
| `updated_by` | `uuid` |
| `updated_at` | `timestamptz` |

### `public.data_intelligence_records`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `record_type` | `text` |
| `entity_type` | `text` |
| `entity_reference` | `text` |
| `payload` | `jsonb` |
| `quality_score` | `numeric(6,5)` |
| `status` | `text` |
| `source` | `text` |
| `generated_at` | `timestamptz` |
| `reviewed_by` | `uuid` |
| `reviewed_at` | `timestamptz` |

### `public.data_quality_issues`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `issue_type` | `text` |
| `entity_type` | `text` |
| `entity_reference_hash` | `text` |
| `field_name` | `text` |
| `severity` | `text` |
| `evidence` | `jsonb` |
| `status` | `text` |
| `assigned_to` | `uuid` |
| `detected_at` | `timestamptz` |
| `resolved_at` | `timestamptz` |

### `public.dead_letter_events`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `source` | `text` |
| `source_event_id` | `text` |
| `payload` | `jsonb` |
| `attempts` | `integer` |
| `last_error` | `text` |
| `status` | `text` |
| `created_at` | `timestamptz` |
| `resolved_at` | `timestamptz` |

### `public.decision_recommendations`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `entity_type` | `text` |
| `entity_id` | `uuid` |
| `recommendation_type` | `text` |
| `recommendation` | `jsonb` |
| `evidence` | `jsonb` |
| `confidence` | `numeric(6,5)` |
| `policy_references` | `text[]` |
| `status` | `text` |
| `model_version` | `text` |
| `human_review_required` | `boolean` |
| `generated_at` | `timestamptz` |
| `reviewed_by` | `uuid` |
| `reviewed_at` | `timestamptz` |

### `public.enterprise_identity_connections`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `provider_type` | `text` |
| `provider_reference` | `text` |
| `verified_domains` | `text[]` |
| `provisioning_mode` | `text` |
| `status` | `text` |
| `metadata_sha256` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.enterprise_session_references`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `profile_id` | `uuid` |
| `provider_session_reference` | `text` |
| `device_hash` | `text` |
| `country_code` | `text` |
| `risk_score` | `smallint` |
| `status` | `text` |
| `last_seen_at` | `timestamptz` |
| `revoked_at` | `timestamptz` |

### `public.erp_account_mappings`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
| `erp_key` | `text` |
| `ledger_account_code` | `text` |
| `external_account_code` | `text` |
| `updated_at` | `timestamptz` |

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

### `public.extension_installations`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `extension_key` | `text` |
| `version` | `text` |
| `manifest_reference` | `text` |
| `manifest_sha256` | `text` |
| `permissions` | `text[]` |
| `status` | `text` |
| `installed_by` | `uuid` |
| `installed_at` | `timestamptz` |

### `public.feature_flag_lifecycle`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
| `flag_key` | `text` |
| `owner_id` | `uuid` |
| `success_metric` | `text` |
| `expires_at` | `timestamptz` |
| `review_status` | `text` |
| `reviewed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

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

### `public.field_sync_batches`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `device_reference_hash` | `text` |
| `assigned_to` | `uuid` |
| `operation_count` | `integer` |
| `payload_reference` | `text` |
| `payload_sha256` | `text` |
| `status` | `text` |
| `conflict_summary` | `jsonb` |
| `uploaded_at` | `timestamptz` |
| `applied_at` | `timestamptz` |

### `public.financial_adjustment_requests`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `adjustment_type` | `text` |
| `entity_type` | `text` |
| `entity_id` | `uuid` |
| `amount` | `numeric(18,4)` |
| `currency` | `text` |
| `exchange_rate` | `numeric(18,8)` |
| `reason` | `text` |
| `status` | `text` |
| `requested_by` | `uuid` |
| `decided_by` | `uuid` |
| `decided_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.financial_approval_requests`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `operation` | `text` |
| `payload` | `jsonb` |
| `payload_hash` | `text` |
| `amount` | `numeric(18, 4)` |
| `currency` | `text` |
| `rationale` | `text` |
| `status` | `text` |
| `idempotency_key` | `text` |
| `requested_by` | `uuid` |
| `decided_by` | `uuid` |
| `decision_note` | `text` |
| `decided_at` | `timestamptz` |
| `consumed_at` | `timestamptz` |
| `expires_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.financial_archive_requests`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `requested_from` | `timestamptz` |
| `requested_to` | `timestamptz` |
| `reason` | `text` |
| `status` | `text` |
| `result_count` | `bigint` |
| `requested_by` | `uuid` |
| `created_at` | `timestamptz` |
| `expires_at` | `timestamptz` |

### `public.financial_authenticators`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `profile_id` | `uuid` |
| `kind` | `text` |
| `credential_id_hash` | `text` |
| `provider_reference` | `text` |
| `display_name` | `text` |
| `last_used_at` | `timestamptz` |
| `revoked_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.financial_evidence_exports`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `period_id` | `uuid` |
| `requested_by` | `uuid` |
| `artifact_path` | `text` |
| `artifact_payload` | `text` |
| `artifact_sha256` | `text` |
| `signature_reference` | `text` |
| `last_error` | `text` |
| `locked_at` | `timestamptz` |
| `locked_by` | `text` |
| `attempts` | `integer` |
| `status` | `text` |
| `created_at` | `timestamptz` |
| `completed_at` | `timestamptz` |

### `public.financial_export_jobs`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `erp_key` | `text` |
| `period_id` | `uuid` |
| `status` | `text` |
| `artifact_payload` | `text` |
| `artifact_sha256` | `text` |
| `last_error` | `text` |
| `locked_at` | `timestamptz` |
| `locked_by` | `text` |
| `attempts` | `integer` |
| `requested_by` | `uuid` |
| `created_at` | `timestamptz` |
| `completed_at` | `timestamptz` |

### `public.financial_incidents`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `incident_type` | `text` |
| `severity` | `text` |
| `status` | `text` |
| `summary` | `text` |
| `timeline` | `jsonb` |
| `assigned_to` | `uuid` |
| `detected_at` | `timestamptz` |
| `resolved_at` | `timestamptz` |

### `public.financial_policy_rules`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `name` | `text` |
| `operation` | `text` |
| `role` | `public.member_role` |
| `currency` | `text` |
| `amount_limit` | `numeric(18,4)` |
| `allowed_weekdays` | `smallint[]` |
| `starts_at` | `time` |
| `ends_at` | `time` |
| `require_aal2` | `boolean` |
| `require_distinct_approver` | `boolean` |
| `enabled` | `boolean` |
| `version` | `integer` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.financial_query_plan_evidence`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `query_name` | `text` |
| `plan_sha256` | `text` |
| `execution_ms` | `numeric(12,3)` |
| `rows_examined` | `bigint` |
| `sequential_scan` | `boolean` |
| `recorded_at` | `timestamptz` |

### `public.financial_retention_policies`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
| `provider_event_days` | `integer` |
| `receipt_days` | `integer` |
| `audit_days` | `integer` |
| `legal_hold` | `boolean` |
| `updated_at` | `timestamptz` |

### `public.financial_session_risk_events`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `profile_id` | `uuid` |
| `session_fingerprint_hash` | `text` |
| `risk_score` | `smallint` |
| `decision` | `text` |
| `reasons` | `text[]` |
| `evaluated_at` | `timestamptz` |

### `public.financial_slo_windows`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `window_started_at` | `timestamptz` |
| `window_ended_at` | `timestamptz` |
| `intents_created` | `bigint` |
| `intents_confirmed` | `bigint` |
| `webhooks_received` | `bigint` |
| `webhooks_rejected` | `bigint` |
| `confirmation_p95_ms` | `integer` |
| `reconciliation_p95_ms` | `integer` |
| `created_at` | `timestamptz` |

### `public.financial_strategy_records`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `record_type` | `text` |
| `entity_type` | `text` |
| `entity_id` | `uuid` |
| `amount` | `numeric(18,4)` |
| `currency` | `text` |
| `configuration` | `jsonb` |
| `status` | `text` |
| `requested_by` | `uuid` |
| `approved_by` | `uuid` |
| `effective_from` | `timestamptz` |
| `effective_to` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.financial_synthetic_probes`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `provider_key` | `text` |
| `probe_type` | `text` |
| `status` | `text` |
| `latency_ms` | `integer` |
| `error_code` | `text` |
| `checked_at` | `timestamptz` |

### `public.governed_bulk_operations`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `operation_type` | `text` |
| `target_type` | `text` |
| `target_filter` | `jsonb` |
| `preview_count` | `integer` |
| `preview_amount` | `numeric(18,4)` |
| `preview_sha256` | `text` |
| `status` | `text` |
| `requested_by` | `uuid` |
| `approved_by` | `uuid` |
| `idempotency_key` | `text` |
| `undo_until` | `timestamptz` |
| `applied_at` | `timestamptz` |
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

### `public.identity_provisioning_events`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `connection_id` | `uuid` |
| `external_event_id` | `text` |
| `operation` | `text` |
| `subject_hash` | `text` |
| `status` | `text` |
| `detail` | `jsonb` |
| `occurred_at` | `timestamptz` |

### `public.incident_timeline_events`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `incident_id` | `uuid` |
| `event_type` | `text` |
| `detail` | `jsonb` |
| `actor_id` | `uuid` |
| `evidence_reference` | `text` |
| `occurred_at` | `timestamptz` |

### `public.integration_approval_requests`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `name` | `text` |
| `provider_key` | `text` |
| `environment` | `text` |
| `capabilities` | `text[]` |
| `status` | `text` |
| `requested_by` | `uuid` |
| `decided_by` | `uuid` |
| `decision_note` | `text` |
| `decided_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.integration_delivery_endpoints`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `approval_request_id` | `uuid` |
| `provider_key` | `text` |
| `credential_reference` | `text` |
| `subscribed_events` | `text[]` |
| `status` | `text` |
| `consecutive_failures` | `integer` |
| `last_success_at` | `timestamptz` |
| `last_failure_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.integration_delivery_jobs`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `endpoint_id` | `uuid` |
| `event_type` | `text` |
| `idempotency_key` | `text` |
| `payload` | `jsonb` |
| `payload_sha256` | `text` |
| `status` | `text` |
| `attempts` | `integer` |
| `available_at` | `timestamptz` |
| `locked_at` | `timestamptz` |
| `response_status` | `integer` |
| `last_error` | `text` |
| `delivered_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.integration_marketplace_installations`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `integration_key` | `text` |
| `version` | `text` |
| `publisher_reference` | `text` |
| `manifest_reference` | `text` |
| `manifest_sha256` | `text` |
| `permissions` | `text[]` |
| `certification_profile` | `jsonb` |
| `status` | `text` |
| `requested_by` | `uuid` |
| `approved_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.just_in_time_access_requests`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `requested_by` | `uuid` |
| `requested_permission` | `text` |
| `reason` | `text` |
| `duration_minutes` | `integer` |
| `status` | `text` |
| `decided_by` | `uuid` |
| `decided_at` | `timestamptz` |
| `expires_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.ledger_accounts`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `code` | `text` |
| `name` | `text` |
| `account_type` | `text` |
| `currency` | `text` |
| `created_at` | `timestamptz` |

### `public.ledger_entries`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `transaction_id` | `uuid` |
| `account_id` | `uuid` |
| `direction` | `text` |
| `amount` | `numeric(18,4)` |
| `currency` | `text` |
| `created_at` | `timestamptz` |

### `public.ledger_transactions`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `source_type` | `text` |
| `source_id` | `uuid` |
| `description` | `text` |
| `occurred_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.liquidity_forecast_scenarios`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `name` | `text` |
| `base_currency` | `text` |
| `horizon_started_on` | `date` |
| `horizon_ended_on` | `date` |
| `assumptions` | `jsonb` |
| `status` | `text` |
| `forecast` | `jsonb` |
| `lower_bound` | `numeric(18,4)` |
| `expected_amount` | `numeric(18,4)` |
| `upper_bound` | `numeric(18,4)` |
| `confidence` | `numeric(6,5)` |
| `requested_by` | `uuid` |
| `approved_by` | `uuid` |
| `generated_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.metric_catalog_entries`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `metric_key` | `text` |
| `name` | `text` |
| `definition` | `text` |
| `formula` | `text` |
| `owner_id` | `uuid` |
| `grain` | `text` |
| `dimensions` | `text[]` |
| `quality_status` | `text` |
| `updated_at` | `timestamptz` |

### `public.model_governance_reviews`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `model_key` | `text` |
| `model_version` | `text` |
| `review_type` | `text` |
| `metrics` | `jsonb` |
| `thresholds` | `jsonb` |
| `findings` | `jsonb` |
| `status` | `text` |
| `requested_by` | `uuid` |
| `approved_by` | `uuid` |
| `evidence_reference` | `text` |
| `created_at` | `timestamptz` |

### `public.notification_delivery_preferences`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
| `profile_id` | `uuid` |
| `channels` | `text[]` |
| `event_types` | `text[]` |
| `quiet_hours_start` | `time` |
| `quiet_hours_end` | `time` |
| `timezone` | `text` |
| `updated_at` | `timestamptz` |

### `public.operational_work_items`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `source_type` | `text` |
| `source_key` | `text` |
| `title` | `text` |
| `detail` | `text` |
| `priority` | `text` |
| `status` | `text` |
| `assigned_to` | `uuid` |
| `sla_due_at` | `timestamptz` |
| `completed_at` | `timestamptz` |
| `outcome` | `text` |
| `version` | `integer` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |

### `public.organization_key_versions`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `key_purpose` | `text` |
| `kms_key_reference` | `text` |
| `version` | `integer` |
| `status` | `text` |
| `activated_at` | `timestamptz` |
| `retired_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.organization_role_permissions`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
| `role` | `public.member_role` |
| `permission` | `text` |
| `enabled` | `boolean` |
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

### `public.policy_design_versions`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `policy_key` | `text` |
| `version` | `integer` |
| `policy_type` | `text` |
| `visual_definition` | `jsonb` |
| `compiled_definition` | `jsonb` |
| `simulation_id` | `uuid` |
| `status` | `text` |
| `created_by` | `uuid` |
| `approved_by` | `uuid` |
| `created_at` | `timestamptz` |
| `published_at` | `timestamptz` |

### `public.policy_simulation_runs`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `policy_type` | `text` |
| `policy_key` | `text` |
| `proposed_configuration` | `jsonb` |
| `sample_started_on` | `date` |
| `sample_ended_on` | `date` |
| `status` | `text` |
| `metrics` | `jsonb` |
| `findings` | `jsonb` |
| `requested_by` | `uuid` |
| `completed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.portal_evidence_submissions`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `client_id` | `uuid` |
| `invoice_id` | `uuid` |
| `evidence_type` | `text` |
| `object_reference` | `text` |
| `sha256` | `text` |
| `status` | `text` |
| `reviewed_by` | `uuid` |
| `reviewed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.portal_payment_plan_requests`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `client_id` | `uuid` |
| `invoice_ids` | `uuid[]` |
| `installment_count` | `smallint` |
| `first_due_on` | `date` |
| `total_amount` | `numeric(18,4)` |
| `currency` | `text` |
| `note` | `text` |
| `idempotency_key` | `text` |
| `status` | `text` |
| `reviewed_by` | `uuid` |
| `reviewed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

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
| `client_id` | `uuid` |
| `payment_link_id` | `uuid` |
| `session_hash` | `text` |
| `expires_at` | `timestamptz` |
| `last_accessed_at` | `timestamptz` |
| `revoked_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.portfolio_intelligence_snapshots`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `snapshot_on` | `date` |
| `analysis_type` | `text` |
| `segment_key` | `text` |
| `sample_size` | `integer` |
| `metrics` | `jsonb` |
| `suppressed` | `boolean` |
| `explanation` | `text` |
| `model_version` | `text` |
| `created_at` | `timestamptz` |

### `public.privacy_incidents`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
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
| `requested_by` | `uuid` |
| `request_type` | `text` |
| `status` | `text` |
| `due_at` | `timestamptz` |
| `completed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.privacy_security_controls`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `control_type` | `text` |
| `target_type` | `text` |
| `target_reference` | `text` |
| `configuration` | `jsonb` |
| `status` | `text` |
| `requested_by` | `uuid` |
| `approved_by` | `uuid` |
| `expires_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.product_evolution_records`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `record_type` | `text` |
| `record_key` | `text` |
| `configuration` | `jsonb` |
| `status` | `text` |
| `scheduled_at` | `timestamptz` |
| `evidence_reference` | `text` |
| `evidence_sha256` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.production_validation_runs`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `validation_type` | `text` |
| `environment` | `text` |
| `status` | `text` |
| `release_id` | `text` |
| `evidence_reference` | `text` |
| `evidence_sha256` | `text` |
| `metrics` | `jsonb` |
| `started_at` | `timestamptz` |
| `completed_at` | `timestamptz` |
| `recorded_at` | `timestamptz` |

### `public.profitability_snapshots`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `period_started_on` | `date` |
| `period_ended_on` | `date` |
| `dimension_type` | `text` |
| `dimension_key` | `text` |
| `currency` | `text` |
| `recovered_amount` | `numeric(18,4)` |
| `direct_cost` | `numeric(18,4)` |
| `allocated_cost` | `numeric(18,4)` |
| `contribution_amount` | `numeric(18,4)` |
| `source_references` | `jsonb` |
| `evidence_sha256` | `text` |
| `created_at` | `timestamptz` |

### `public.protected_export_requests`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `export_type` | `text` |
| `filters` | `jsonb` |
| `classification` | `text` |
| `watermark` | `text` |
| `requested_by` | `uuid` |
| `approved_by` | `uuid` |
| `status` | `text` |
| `artifact_reference` | `text` |
| `artifact_sha256` | `text` |
| `expires_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.provider_certification_runs`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `provider_key` | `text` |
| `environment` | `text` |
| `status` | `text` |
| `checks` | `jsonb` |
| `artifact_sha256` | `text` |
| `executed_at` | `timestamptz` |

### `public.provider_circuit_breakers`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
| `provider_key` | `text` |
| `state` | `text` |
| `consecutive_failures` | `integer` |
| `opened_at` | `timestamptz` |
| `retry_after` | `timestamptz` |
| `last_success_at` | `timestamptz` |
| `last_failure_at` | `timestamptz` |
| `last_error_code` | `text` |
| `updated_at` | `timestamptz` |

### `public.provider_secret_rotations`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `provider_key` | `text` |
| `active_version` | `text` |
| `previous_version` | `text` |
| `overlap_ends_at` | `timestamptz` |
| `status` | `text` |
| `updated_at` | `timestamptz` |

### `public.relationship_graph_edges`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `from_type` | `text` |
| `from_key_hash` | `text` |
| `to_type` | `text` |
| `to_key_hash` | `text` |
| `relation_type` | `text` |
| `confidence` | `numeric(6,5)` |
| `source_references` | `jsonb` |
| `status` | `text` |
| `reviewed_by` | `uuid` |
| `reviewed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.retention_policy_versions`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `version` | `integer` |
| `status` | `text` |
| `category_days` | `jsonb` |
| `legal_basis` | `text` |
| `requested_by` | `uuid` |
| `approved_by` | `uuid` |
| `activated_at` | `timestamptz` |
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

### `public.saved_workspace_views`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `owner_id` | `uuid` |
| `name` | `text` |
| `capability` | `text` |
| `query` | `jsonb` |
| `shared` | `boolean` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |

### `public.scheduled_operational_reports`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `name` | `text` |
| `report_type` | `text` |
| `recurrence` | `text` |
| `delivery_reference` | `text` |
| `status` | `text` |
| `next_run_at` | `timestamptz` |
| `last_run_at` | `timestamptz` |
| `last_artifact_sha256` | `text` |
| `last_error` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.secure_documents`

RLS habilitada · 2 políticas

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `client_id` | `uuid` |
| `invoice_id` | `uuid` |
| `kind` | `text` |
| `file_name` | `text` |
| `storage_path` | `text` |
| `status` | `text` |
| `expires_at` | `timestamptz` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.security_operations_records`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `record_type` | `text` |
| `severity` | `text` |
| `title` | `text` |
| `details` | `jsonb` |
| `status` | `text` |
| `assigned_to` | `uuid` |
| `evidence_reference` | `text` |
| `detected_at` | `timestamptz` |
| `resolved_at` | `timestamptz` |

### `public.synthetic_journey_runs`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `journey_key` | `text` |
| `environment` | `text` |
| `status` | `text` |
| `release_id` | `text` |
| `observations` | `jsonb` |
| `duration_ms` | `integer` |
| `started_at` | `timestamptz` |
| `completed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.tenant_cost_snapshots`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `period_started_on` | `date` |
| `period_ended_on` | `date` |
| `currency` | `text` |
| `cost_categories` | `jsonb` |
| `usage_metrics` | `jsonb` |
| `source` | `text` |
| `recorded_at` | `timestamptz` |

### `public.trusted_device_references`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `profile_id` | `uuid` |
| `device_fingerprint_hash` | `text` |
| `provider_reference` | `text` |
| `display_name` | `text` |
| `trust_level` | `text` |
| `last_seen_at` | `timestamptz` |
| `revoked_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.user_presence_leases`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
| `profile_id` | `uuid` |
| `capability` | `text` |
| `entity_type` | `text` |
| `entity_id` | `uuid` |
| `lease_id` | `uuid` |
| `expires_at` | `timestamptz` |
| `updated_at` | `timestamptz` |

### `public.workforce_operation_plans`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `plan_type` | `text` |
| `name` | `text` |
| `segment_key` | `text` |
| `period_started_on` | `date` |
| `period_ended_on` | `date` |
| `configuration` | `jsonb` |
| `status` | `text` |
| `created_by` | `uuid` |
| `approved_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.workspace_notification_states`

RLS habilitada · 2 políticas

| Columna | Tipo |
| --- | --- |
| `organization_id` | `uuid` |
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
| `organization_id` | `uuid` |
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

### `public.collection_model_monitoring_windows`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `model_version_id` | `uuid` |
| `window_started_at` | `timestamptz` |
| `window_ended_at` | `timestamptz` |
| `sample_size` | `integer` |
| `performance_score` | `numeric(8,5)` |
| `drift_score` | `numeric(8,5)` |
| `status` | `text` |
| `metrics` | `jsonb` |
| `created_at` | `timestamptz` |

### `public.collection_model_versions`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `model_key` | `text` |
| `version` | `integer` |
| `role` | `text` |
| `explanation_schema` | `jsonb` |
| `artifact_reference` | `text` |
| `artifact_sha256` | `text` |
| `approved_by` | `uuid` |
| `activated_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.collection_rule_versions`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `rule_id` | `uuid` |
| `version` | `integer` |
| `configuration` | `jsonb` |
| `status` | `text` |
| `created_by` | `uuid` |
| `reviewed_by` | `uuid` |
| `review_note` | `text` |
| `reviewed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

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

### `public.collection_strategy_assignments`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `experiment_id` | `uuid` |
| `client_id` | `uuid` |
| `variant_key` | `text` |
| `assignment_hash` | `text` |
| `assigned_at` | `timestamptz` |
| `outcome` | `jsonb` |
| `measured_at` | `timestamptz` |

### `public.collection_strategy_backtests`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `name` | `text` |
| `configuration` | `jsonb` |
| `status` | `text` |
| `sample_started_on` | `date` |
| `sample_ended_on` | `date` |
| `metrics` | `jsonb` |
| `artifact_sha256` | `text` |
| `locked_at` | `timestamptz` |
| `attempts` | `integer` |
| `last_error` | `text` |
| `requested_by` | `uuid` |
| `completed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.collection_strategy_experiments`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `name` | `text` |
| `hypothesis` | `text` |
| `variants` | `jsonb` |
| `primary_metric` | `text` |
| `allocation_percent` | `smallint` |
| `status` | `text` |
| `starts_at` | `timestamptz` |
| `ends_at` | `timestamptz` |
| `approved_by` | `uuid` |
| `created_by` | `uuid` |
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

### `public.field_collection_visits`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `client_id` | `uuid` |
| `case_id` | `uuid` |
| `assigned_to` | `uuid` |
| `scheduled_at` | `timestamptz` |
| `status` | `text` |
| `location_grid` | `text` |
| `evidence_reference` | `text` |
| `evidence_sha256` | `text` |
| `outcome` | `text` |
| `created_at` | `timestamptz` |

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

### `public.payment_chargebacks`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `payment_intent_id` | `uuid` |
| `provider_case_id` | `text` |
| `amount` | `numeric(18,4)` |
| `currency` | `text` |
| `status` | `text` |
| `evidence_due_at` | `timestamptz` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |

### `public.payment_financial_adjustments`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `settlement_line_id` | `uuid` |
| `adjustment_type` | `text` |
| `amount` | `numeric(18,4)` |
| `currency` | `text` |
| `created_at` | `timestamptz` |

### `public.payment_intents`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `payment_link_id` | `uuid` |
| `invoice_id` | `uuid` |
| `provider_key` | `text` |
| `provider_intent_id` | `text` |
| `checkout_url` | `text` |
| `idempotency_key` | `text` |
| `amount` | `numeric(18, 4)` |
| `currency` | `text` |
| `status` | `text` |
| `expires_at` | `timestamptz` |
| `created_at` | `timestamptz` |
| `updated_at` | `timestamptz` |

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

### `public.payment_provider_events`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `bigint` |
| `organization_id` | `uuid` |
| `provider_key` | `text` |
| `provider_event_id` | `text` |
| `payment_intent_id` | `uuid` |
| `event_type` | `text` |
| `payload_sha256` | `text` |
| `signature_valid` | `boolean` |
| `received_at` | `timestamptz` |

### `public.payment_receipts`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `payment_intent_id` | `uuid` |
| `provider_receipt_id` | `text` |
| `document_path` | `text` |
| `issued_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.payment_reconciliation_exceptions`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `payment_intent_id` | `uuid` |
| `exception_type` | `text` |
| `details` | `jsonb` |
| `status` | `text` |
| `resolved_by` | `uuid` |
| `resolution_note` | `text` |
| `detected_at` | `timestamptz` |
| `resolved_at` | `timestamptz` |

### `public.payment_refunds`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `payment_id` | `uuid` |
| `amount` | `numeric(18,4)` |
| `currency` | `text` |
| `reason` | `text` |
| `status` | `text` |
| `requested_by` | `uuid` |
| `decided_by` | `uuid` |
| `provider_refund_id` | `text` |
| `decided_at` | `timestamptz` |
| `completed_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.payment_reversals`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `payment_id` | `uuid` |
| `invoice_id` | `uuid` |
| `currency` | `text` |
| `amount` | `numeric(18, 4)` |
| `reason` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz` |

### `public.payment_settlement_lines`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `settlement_id` | `uuid` |
| `payment_intent_id` | `uuid` |
| `provider_transaction_id` | `text` |
| `gross_amount` | `numeric(18,4)` |
| `fee_amount` | `numeric(18,4)` |
| `tax_amount` | `numeric(18,4)` |
| `net_amount` | `numeric(18,4)` |
| `currency` | `text` |
| `match_status` | `text` |
| `created_at` | `timestamptz` |

### `public.payment_settlements`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `provider_key` | `text` |
| `provider_settlement_id` | `text` |
| `currency` | `text` |
| `gross_amount` | `numeric(18,4)` |
| `fee_amount` | `numeric(18,4)` |
| `tax_amount` | `numeric(18,4)` |
| `net_amount` | `numeric(18,4)` |
| `settled_at` | `timestamptz` |
| `status` | `text` |
| `payload_sha256` | `text` |
| `reconciled_by` | `uuid` |
| `reconciled_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.payment_status_transitions`

RLS no habilitada

| Columna | Tipo |
| --- | --- |
| `from_status` | `text` |
| `to_status` | `text` |
| `terminal` | `boolean` |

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

### `public.portfolio_import_job_errors`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `job_id` | `uuid` |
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

### `public.provider_payment_method_tokens`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `client_id` | `uuid` |
| `provider_key` | `text` |
| `provider_token_reference` | `text` |
| `display_label` | `text` |
| `expires_on` | `date` |
| `revoked_at` | `timestamptz` |
| `created_at` | `timestamptz` |

### `public.unidentified_payment_cases`

RLS habilitada · 1 política

| Columna | Tipo |
| --- | --- |
| `id` | `uuid` |
| `organization_id` | `uuid` |
| `external_reference` | `text` |
| `amount` | `numeric(18,4)` |
| `currency` | `text` |
| `received_at` | `timestamptz` |
| `source` | `text` |
| `candidate_matches` | `jsonb` |
| `status` | `text` |
| `resolved_payment_id` | `uuid` |
| `assigned_to` | `uuid` |
| `created_at` | `timestamptz` |
