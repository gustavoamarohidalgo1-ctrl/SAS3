// Materializa diariamente las reglas de cobranza en tareas y mensajes.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { requireWorkerSecret } from "../_shared/require-auth.ts";

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const unauthorized = requireWorkerSecret(request, "process-collection-automation", requestId);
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
    const { data, error } = await supabase.rpc("run_collection_automation", {
      batch_size: batchSize,
    });
    if (error) throw error;
    logEvent("info", "collection_automation.completed", {
      requestId,
      batchSize,
      result: data,
    });
    return Response.json({ ok: true, requestId, result: data });
  } catch (error) {
    await supabase.from("automation_runs").insert({
      status: "failed",
      completed_at: new Date().toISOString(),
      requested_batch_size: batchSize,
      failure_code: "automation_execution_failed",
      metadata: { requestId },
    });
    logEvent("error", "collection_automation.failed", {
      requestId,
      error: errorMessage(error),
    });
    return Response.json(
      { ok: false, requestId, error: errorMessage(error) },
      { status: 500 },
    );
  }
});
