import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { requireSharedSecret } from "../_shared/require-auth.ts";
import { parseSloMeasurement } from "../_shared/slo-contract.ts";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const unauthorized = requireSharedSecret(request, {
    header: "x-slo-ingest-secret",
    envName: "SLO_INGEST_SHARED_SECRET",
    requestId,
  });
  if (unauthorized) return unauthorized;
  if (request.method !== "POST") {
    return Response.json(
      { requestId, error: "Método no permitido." },
      { status: 405 },
    );
  }
  if (Number(request.headers.get("content-length") ?? "0") > 16_384) {
    return Response.json(
      { requestId, error: "El cuerpo excede el límite." },
      { status: 413 },
    );
  }

  try {
    const measurement = parseSloMeasurement(await request.json());
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      supabaseSecretKey(),
    );
    const { data, error } = await supabase.rpc(
      "record_api_slo_window",
      measurement,
    );
    if (error) throw error;
    const result = data as { duplicate?: boolean };
    logEvent("info", "api_slo.ingested", {
      requestId,
      source: measurement.measurement_source,
      countryCode: measurement.measurement_country_code,
      deploymentRegion: measurement.measurement_deployment_region,
      resource: measurement.requested_resource,
      authenticationType: measurement.requested_authentication_type,
      duplicate: Boolean(result.duplicate),
    });
    return Response.json(
      { requestId, ...result },
      { status: result.duplicate ? 200 : 201 },
    );
  } catch (error) {
    const isInput = error instanceof TypeError;
    logEvent(isInput ? "warn" : "error", "api_slo.ingest_failed", {
      requestId,
      error: errorMessage(error),
    });
    return Response.json(
      {
        requestId,
        error: isInput ? errorMessage(error) : "No se registró la ventana SLI.",
      },
      { status: isInput ? 400 : 500 },
    );
  }
});
