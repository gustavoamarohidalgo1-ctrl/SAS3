// Ejecutor diario de las políticas de retención habilitadas por organización.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { requireWorkerSecret } from "../_shared/require-auth.ts";

interface RetentionResult {
  processedOrganizations: number;
  asOf: string;
}

async function purgeRetentionEvidence(
  supabase: ReturnType<typeof createClient>,
) {
  const procedures = [
    "purge_api_request_buckets",
    "purge_api_slo_windows",
    "purge_dr_drill_evidence",
    "purge_release_evidence",
    "purge_infrastructure_topology_evidence",
    "purge_tenant_isolation_evidence",
    "purge_regional_analytics",
    "purge_operational_ephemera",
  ] as const;
  const deleted: Record<(typeof procedures)[number], number> = {
    purge_api_request_buckets: 0,
    purge_api_slo_windows: 0,
    purge_dr_drill_evidence: 0,
    purge_release_evidence: 0,
    purge_infrastructure_topology_evidence: 0,
    purge_tenant_isolation_evidence: 0,
    purge_regional_analytics: 0,
    purge_operational_ephemera: 0,
  };
  for (const procedure of procedures) {
    const result = await supabase.rpc(procedure);
    if (result.error) throw result.error;
    deleted[procedure] = Number(result.data ?? 0);
  }
  const financialArchive = await supabase.rpc("archive_expired_financial_events", {
    cutoff: new Date().toISOString(),
  });
  if (financialArchive.error) throw financialArchive.error;
  return { ...deleted, archivedFinancialEvents: Number(financialArchive.data ?? 0) };
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const unauthorized = requireWorkerSecret(request, "process-retention", requestId);
  if (unauthorized) return unauthorized;

  const requestedBatch = Number(new URL(request.url).searchParams.get("batch"));
  const batchSize = Number.isFinite(requestedBatch)
    ? Math.max(1, Math.min(500, requestedBatch))
    : 100;
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabaseSecretKey(),
  );

  try {
    const { data, error } = await supabase.rpc("apply_retention_policies", {
      batch_size: batchSize,
    });
    if (error) throw error;
    const deleted = await purgeRetentionEvidence(supabase);
    const result = data as RetentionResult;
    const deletionCounts = {
      deletedApiRequestBuckets: deleted.purge_api_request_buckets,
      deletedApiSloWindows: deleted.purge_api_slo_windows,
      deletedDrDrillEvidence: deleted.purge_dr_drill_evidence,
      deletedReleaseEvidence: deleted.purge_release_evidence,
      deletedInfrastructureTopologyEvidence:
        deleted.purge_infrastructure_topology_evidence,
      deletedTenantIsolationEvidence:
        deleted.purge_tenant_isolation_evidence,
      deletedRegionalAnalytics: deleted.purge_regional_analytics,
      deletedEphemera: deleted.purge_operational_ephemera,
      archivedFinancialEvents: deleted.archivedFinancialEvents,
    };
    logEvent("info", "retention_worker.completed", {
      requestId,
      processedOrganizations: Number(result.processedOrganizations ?? 0),
      ...deletionCounts,
      asOf: result.asOf,
    });
    return Response.json({
      ok: true,
      requestId,
      ...result,
      ...deletionCounts,
    });
  } catch (error) {
    logEvent("error", "retention_worker.failed", {
      requestId,
      error: errorMessage(error),
    });
    return Response.json(
      { ok: false, requestId, error: errorMessage(error) },
      { status: 500 },
    );
  }
});
