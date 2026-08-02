import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { requireWorkerSecret } from "../_shared/require-auth.ts";

function previousMonthStart() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
    .toISOString()
    .slice(0, 10);
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const unauthorized = requireWorkerSecret(request, "process-regional-analytics", requestId);
  if (unauthorized) return unauthorized;
  if (request.method !== "POST") {
    return Response.json(
      { error: "Método no permitido.", requestId },
      { status: 405 },
    );
  }

  const requestedMonth =
    new URL(request.url).searchParams.get("month") ?? previousMonthStart();
  if (!/^\d{4}-\d{2}-01$/u.test(requestedMonth)) {
    return Response.json(
      { error: "El mes debe usar YYYY-MM-01.", requestId },
      { status: 400 },
    );
  }
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabaseSecretKey(),
  );

  try {
    const { data, error } = await supabase.rpc(
      "refresh_regional_portfolio_analytics",
      { requested_month: requestedMonth },
    );
    if (error) throw error;
    logEvent("info", "regional_analytics.completed", {
      requestId,
      requestedMonth,
      result: data,
    });
    return Response.json({ ok: true, requestId, result: data });
  } catch (error) {
    logEvent("error", "regional_analytics.failed", {
      requestId,
      requestedMonth,
      error: errorMessage(error),
    });
    return Response.json(
      { ok: false, requestId, error: errorMessage(error) },
      { status: 500 },
    );
  }
});
