// Dispatcher general del Outbox y proyección de métricas operativas.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { requireWorkerSecret } from "../_shared/require-auth.ts";

interface OperationalHealth {
  outbox_pending: number;
  outbox_oldest_seconds: number;
  deliveries_failed: number;
  messages_pending: number;
  messages_oldest_seconds: number;
  messages_exhausted: number;
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const unauthorized = requireWorkerSecret(request, "process-outbox", requestId);
  if (unauthorized) return unauthorized;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabaseSecretKey(),
  );
  const workerId = `outbox-${crypto.randomUUID()}`;
  const requestedBatch = Number(new URL(request.url).searchParams.get("batch"));
  const batchSize = Number.isFinite(requestedBatch)
    ? Math.max(1, Math.min(500, requestedBatch))
    : 100;

  try {
    const { data: distributed, error: distributionError } = await supabase.rpc(
      "fanout_outbox_events",
      { worker_id: workerId, batch_size: batchSize },
    );
    if (distributionError) throw distributionError;

    const { data: projected, error: projectionError } = await supabase.rpc(
      "project_operational_metrics",
      { worker_id: workerId, batch_size: batchSize },
    );
    if (projectionError) throw projectionError;

    const { data: healthRows, error: healthError } = await supabase.rpc(
      "operational_health",
    );
    if (healthError) throw healthError;
    const health = (healthRows?.[0] ?? {}) as OperationalHealth;

    if (
      Number(health.outbox_oldest_seconds) > 300 ||
      Number(health.messages_oldest_seconds) > 300 ||
      Number(health.deliveries_failed) > 0 ||
      Number(health.messages_exhausted) > 0
    ) {
      logEvent("warn", "outbox_worker.slo_at_risk", {
        requestId,
        workerId,
        ...health,
      });
    }

    logEvent("info", "outbox_worker.batch_completed", {
      requestId,
      workerId,
      distributed: Number(distributed ?? 0),
      projected: Number(projected ?? 0),
      ...health,
    });
    return Response.json({
      ok: true,
      requestId,
      workerId,
      distributed: Number(distributed ?? 0),
      projected: Number(projected ?? 0),
      health,
    });
  } catch (error) {
    logEvent("error", "outbox_worker.failed", {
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
