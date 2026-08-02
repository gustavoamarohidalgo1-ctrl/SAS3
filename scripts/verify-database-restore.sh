#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?Define DATABASE_URL para la base fuente desechable.}"
: "${RESTORE_DATABASE_URL:?Define RESTORE_DATABASE_URL para la base destino vacía.}"

dr_environment="${DR_ENVIRONMENT:-ci}"
dr_data_region="${DR_DATA_REGION:-south-america-west}"
dr_evidence_database_url="${DR_EVIDENCE_DATABASE_URL:-$DATABASE_URL}"
dr_evidence_source="${DR_EVIDENCE_SOURCE:-logical-restore-ci}"
dr_evidence_url="${DR_EVIDENCE_URL:-ci://architecture/restore-drill}"
if [ "$dr_environment" = "production" ]; then
  printf 'El simulacro lógico local no puede etiquetarse como producción.\n' >&2
  exit 2
fi

source_database="$(
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atc "select current_database()"
)"
restore_database="$(
  psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -Atc "select current_database()"
)"

case "$restore_database" in
  cobraclaro_restore_*) ;;
  *)
    printf 'RESTORE_DATABASE_URL debe apuntar a cobraclaro_restore_*; recibido: %s\n' \
      "$restore_database" >&2
    exit 2
    ;;
esac

if [ "$source_database" = "$restore_database" ]; then
  printf 'La base fuente y la base de restauración no pueden ser la misma.\n' >&2
  exit 2
fi

existing_tables="$(
  psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -Atc \
    "select count(*) from pg_tables where schemaname not in ('pg_catalog', 'information_schema')"
)"
if [ "$existing_tables" != "0" ]; then
  printf 'La base destino debe estar vacía; contiene %s tablas.\n' \
    "$existing_tables" >&2
  exit 2
fi

snapshot_query="
select json_build_object(
  'organizations', (select count(*) from public.organizations),
  'clients', (select count(*) from public.clients),
  'invoices', (select count(*) from public.invoices),
  'payments', (select count(*) from public.payments),
  'auditEvents', (select count(*) from public.audit_events),
  'apiClients', (select count(*) from public.api_clients),
  'apiSecrets', (select count(*) from private.api_client_secrets),
  'apiRequestBuckets', (select count(*) from private.api_request_buckets),
  'apiSloWindows', (select count(*) from private.api_slo_windows),
  'drDrillEvidence', (select count(*) from private.dr_drill_evidence),
  'releaseEvidence', (select count(*) from private.release_evidence),
  'infrastructureTopologyEvidence',
    (select count(*) from private.infrastructure_topology_evidence),
  'providerCredentialEvidence',
    (select count(*) from private.provider_credential_evidence),
  'deploymentIdentity',
    (select count(*) from private.deployment_identity),
  'organizationProvisioningRecords',
    (select count(*) from private.organization_provisioning_records),
  'tenantIsolationEvidence',
    (select count(*) from private.tenant_isolation_evidence),
  'regionalAnalyticsRuns',
    (select count(*) from private.regional_analytics_runs),
  'regionalAnalyticsMetrics',
    (select count(*) from private.regional_portfolio_metrics_monthly),
  'outboxEvents', (select count(*) from public.outbox_events),
  'bankConnections', (select count(*) from public.bank_connections),
  'bankMovements', (select count(*) from public.bank_movements),
  'strategicGoals', (select count(*) from public.strategic_goals)
)::text
"

source_snapshot="$(
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atc "$snapshot_query"
)"
started_at="$(date +%s)"
incident_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
backup_file="$(mktemp /tmp/cobraclaro-restore-drill.XXXXXX.dump)"

cleanup_backup() {
  case "$backup_file" in
    /tmp/cobraclaro-restore-drill.*.dump)
      test ! -f "$backup_file" || unlink "$backup_file"
      ;;
  esac
}
trap cleanup_backup EXIT

pg_dump "$DATABASE_URL" \
  --format=custom \
  --no-owner \
  --file="$backup_file"

pg_restore \
  --exit-on-error \
  --no-owner \
  --dbname="$RESTORE_DATABASE_URL" \
  "$backup_file"

psql "$RESTORE_DATABASE_URL" \
  -v ON_ERROR_STOP=1 \
  -f supabase/tests/restore_verification.sql >/dev/null

restored_snapshot="$(
  psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -Atc "$snapshot_query"
)"
if [ "$source_snapshot" != "$restored_snapshot" ]; then
  printf 'Los conteos restaurados no coinciden.\nFuente: %s\nDestino: %s\n' \
    "$source_snapshot" "$restored_snapshot" >&2
  exit 1
fi

finished_at="$(date +%s)"
service_validated_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
duration_seconds="$((finished_at - started_at))"
dataset_organization_count="$(
  psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -Atc \
    "select count(*) from public.organizations"
)"
dataset_invoice_count="$(
  psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -Atc \
    "select count(*) from public.invoices"
)"
dr_evidence="$(
  psql "$dr_evidence_database_url" \
    -v ON_ERROR_STOP=1 \
    -v measurement_source="$dr_evidence_source" \
    -v requested_environment="$dr_environment" \
    -v requested_data_region="$dr_data_region" \
    -v requested_incident_at="$incident_at" \
    -v requested_service_validated_at="$service_validated_at" \
    -v requested_dataset_organization_count="$dataset_organization_count" \
    -v requested_dataset_invoice_count="$dataset_invoice_count" \
    -v requested_evidence_url="$dr_evidence_url" \
    -At \
    -f scripts/sql/record-dr-evidence.sql
)"
printf '{"status":"passed","sourceDatabase":"%s","restoreDatabase":"%s","durationSeconds":%s,"syntheticDataLossSeconds":0,"counts":%s,"drEvidence":%s}\n' \
  "$source_database" \
  "$restore_database" \
  "$duration_seconds" \
  "$restored_snapshot" \
  "$dr_evidence"
