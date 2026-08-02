// Worker regional de sincronización tributaria hacia staging normalizado.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { requireWorkerSecret } from "../_shared/require-auth.ts";
import {
  fetchTaxDocuments,
  type TaxSyncJob,
} from "../_shared/tax-providers.ts";

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const unauthorized = requireWorkerSecret(request, "process-tax-sync", requestId);
  if (unauthorized) return unauthorized;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabaseSecretKey(),
  );
  const workerId = `tax-${crypto.randomUUID()}`;
  const requestedBatch = Number(new URL(request.url).searchParams.get("batch"));
  const batchSize = Number.isFinite(requestedBatch)
    ? Math.max(1, Math.min(100, requestedBatch))
    : 10;

  try {
    const { data, error } = await supabase.rpc("claim_tax_sync_jobs", {
      worker_id: workerId,
      batch_size: batchSize,
    });
    if (error) throw error;
    const jobs = (data ?? []) as TaxSyncJob[];
    let completed = 0;
    let failed = 0;

    for (const job of jobs) {
      try {
        const documents = await fetchTaxDocuments(job);
        const { data: accepted, error: completionError } = await supabase.rpc(
          "complete_tax_sync_job",
          {
            job_id: job.job_id,
            worker_id: workerId,
            success: true,
            documents,
            error: null,
          },
        );
        if (completionError) throw completionError;
        if (!accepted) throw new Error("El lease tributario ya no es válido.");
        completed += 1;
        logEvent("info", "tax_sync.job_completed", {
          requestId,
          workerId,
          organizationId: job.organization_id,
          jobId: job.job_id,
          provider: job.provider_key,
          documentCount: documents.length,
        });
      } catch (jobError) {
        failed += 1;
        const message = errorMessage(jobError);
        const { error: failureError } = await supabase.rpc(
          "complete_tax_sync_job",
          {
            job_id: job.job_id,
            worker_id: workerId,
            success: false,
            documents: [],
            error: message,
          },
        );
        logEvent("error", "tax_sync.job_failed", {
          requestId,
          workerId,
          organizationId: job.organization_id,
          jobId: job.job_id,
          provider: job.provider_key,
          error: failureError ? errorMessage(failureError) : message,
        });
      }
    }

    return Response.json({
      ok: true,
      requestId,
      workerId,
      claimed: jobs.length,
      completed,
      failed,
    });
  } catch (error) {
    logEvent("error", "tax_sync.worker_failed", {
      requestId,
      workerId,
      error: errorMessage(error),
    });
    return Response.json(
      { ok: false, requestId, error: errorMessage(error) },
      { status: 500 },
    );
  }
});
