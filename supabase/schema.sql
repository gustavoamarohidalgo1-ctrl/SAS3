-- CobraClaro: cargador del esquema canónico.
--
-- La única fuente de verdad del esquema es la secuencia de migraciones de
-- supabase/migrations/, aplicada en orden lexicográfico. Este archivo es solo
-- un cargador de conveniencia para psql: incluye cada migración en orden y
-- termina. No contiene DDL propio; no añada sentencias aquí.
--
-- Aplicación sobre una base vacía (las rutas \ir son relativas a este
-- archivo, así que funciona desde cualquier directorio):
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/schema.sql
--
-- equivalente a `bash scripts/apply-database-migrations.sh`.
--
-- Para leer el esquema completo en un solo archivo, genere el snapshot con:
--
--   npx tsx scripts/generate-schema-snapshot.ts   # escribe dist/schema-snapshot.sql
--
-- La política de migraciones (baseline inmutable, modos expand/contract) se
-- valida con `npm run test:migration-policy`.
\set ON_ERROR_STOP on

\ir migrations/202607270001_initial_schema.sql
\ir migrations/202607270002_release_evidence.sql
\ir migrations/202607270003_slo_temporal_coverage.sql
\ir migrations/202607270004_production_reliability_readiness.sql
\ir migrations/202607270005_multizone_topology_evidence.sql
\ir migrations/202607270006_tenant_isolation_evidence.sql
\ir migrations/202607270007_tenant_policy_snapshot.sql
\ir migrations/202607270008_privacy_preserving_regional_analytics.sql
\ir migrations/202607270009_distributed_client_telemetry_quota.sql
\ir migrations/202607270010_isolated_api_sandbox.sql
\ir migrations/202607270011_subscription_domain.sql
\ir migrations/202607270012_entitlement_enforcement.sql
\ir migrations/202607270013_replaceable_messaging_provider.sql
\ir migrations/202607270014_administrator_mfa_enforcement.sql
\ir migrations/202607270015_provider_credential_evidence.sql
\ir migrations/202607270016_deployment_region_identity.sql
\ir migrations/202607270017_organization_provisioning.sql
\ir migrations/202607280001_monthly_portfolio_summary.sql
\ir migrations/202607280002_authoritative_collection_operations.sql
\ir migrations/202607280003_customer_and_automation_lifecycle.sql
\ir migrations/202607280004_outcome_analytics.sql
\ir migrations/202607280005_team_management.sql
\ir migrations/202607280006_secure_customer_portal.sql
\ir migrations/202607280007_invoice_cancellation.sql
\ir migrations/202607280008_privacy_requests.sql
\ir migrations/202607280009_portal_sessions.sql
\ir migrations/202607280010_team_invitation_delivery.sql
\ir migrations/202607280011_privacy_compliance_workflow.sql
\ir migrations/202607280012_fair_automation_runs.sql
\ir migrations/202607280013_approved_message_templates.sql
\ir migrations/202607280014_security_operations_and_observability.sql
\ir migrations/202607280015_client_activity_read_model.sql
\ir migrations/202607280016_stable_primary_command_errors.sql
\ir migrations/202607280017_authoritative_weekly_value.sql
\ir migrations/202607280018_auditable_contact_consent.sql
\ir migrations/202607280019_client_activity_indexes.sql
\ir migrations/202607280020_commercial_operations.sql
\ir migrations/202607280021_commercial_hardening.sql
\ir migrations/202607280022_documents_notifications_templates.sql
\ir migrations/202607280023_repair_renamed_command_labels.sql
\ir migrations/202607280024_commercial_worker_recovery.sql
\ir migrations/202607280025_commercial_security_and_worker_fencing.sql
\ir migrations/202607300001_tax_document_cursor_page.sql
\ir migrations/202607310001_activation_funnel.sql
\ir migrations/202607310002_rls_tenant_derivation_fix.sql
\ir migrations/202607310003_drop_legacy_worker_rpcs.sql
\ir migrations/202608030001_atomic_bulk_payments.sql
\ir migrations/202608030002_financial_control_plane.sql
\ir migrations/202608030003_financial_operations_hardening.sql
\ir migrations/202608030004_financial_production_operations.sql
\ir migrations/202608030005_operational_intelligence_platform.sql
\ir migrations/202608030006_enterprise_experience_and_governance.sql
\ir migrations/202608030007_strategic_expansion_platform.sql
\ir migrations/202608030008_next_evolution_control_plane.sql
\quit
