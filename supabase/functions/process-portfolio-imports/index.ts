// Worker de importaciones grandes con lease y escritura transaccional en SQL.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { requireWorkerSecret } from "../_shared/require-auth.ts";

interface ClaimedImport {
  job_id: string;
  organization_id: string;
  lease_generation: number;
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const unauthorized = requireWorkerSecret(request, "process-portfolio-imports", requestId);
  if (unauthorized) return unauthorized;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabaseSecretKey(),
  );
  const workerId = `portfolio-import-${crypto.randomUUID()}`;
  const requestedBatch = Number(new URL(request.url).searchParams.get("batch"));
  const batchSize = Number.isFinite(requestedBatch)
    ? Math.max(1, Math.min(20, requestedBatch))
    : 5;

  try {
    const { data, error } = await supabase.rpc(
      "claim_portfolio_import_jobs_v2",
      { requested_worker_id: workerId, batch_size: batchSize },
    );
    if (error) throw error;
    const jobs = (data ?? []) as ClaimedImport[];
    let completed = 0;
    let failed = 0;
    for (const job of jobs) {
      const { data: result, error: completionError } = await supabase.rpc(
        "process_portfolio_import_chunk_v2",
        {
          requested_job_id: job.job_id,
          requested_worker_id: workerId,
          requested_lease_generation: job.lease_generation,
          chunk_size: 500,
        },
      );
      const accepted = (result as { accepted?: unknown } | null)?.accepted;
      if (completionError || accepted !== true) {
        failed += 1;
        logEvent("error", "portfolio_import.job_failed", {
          requestId,
          workerId,
          organizationId: job.organization_id,
          jobId: job.job_id,
          error: completionError
            ? errorMessage(completionError)
            : "Lease rechazado o lote inválido.",
        });
      } else {
        completed += (result as { status?: unknown }).status === "completed"
          ? 1 : 0;
        logEvent("info", "portfolio_import.job_completed", {
          requestId,
          workerId,
          organizationId: job.organization_id,
          jobId: job.job_id,
          status: (result as { status?: unknown }).status,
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
    logEvent("error", "portfolio_import.worker_failed", {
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
