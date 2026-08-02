import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  createClient,
  type SupabaseClient,
} from "jsr:@supabase/supabase-js@2";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { requireUserJwt } from "../_shared/require-auth.ts";
import {
  supabasePublishableKey,
  supabaseSecretKey,
} from "../_shared/supabase-keys.ts";
import { recordActivationEvent } from "./record-activation.ts";
import { parseClientTelemetry } from "../_shared/client-telemetry-contract.ts";
import {
  FixedWindowRateLimiter,
  type RateLimitDecision,
} from "../_shared/fixed-window-rate-limiter.ts";
import { parseClientTelemetryQuota } from "../_shared/client-telemetry-quota.ts";

const rateLimiter = new FixedWindowRateLimiter(20, 60_000, 10_000);

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function rateLimitHeaders(decision?: RateLimitDecision) {
  if (!decision) return {};
  return {
    "X-RateLimit-Limit": String(decision.limit),
    "X-RateLimit-Remaining": String(decision.remaining),
    "X-RateLimit-Reset": String(Math.ceil(decision.resetAt / 1000)),
  };
}

function responseHeaders(request: Request) {
  const configuredOrigin =
    Deno.env.get("CLIENT_TELEMETRY_ALLOWED_ORIGIN") ?? "*";
  const requestOrigin = request.headers.get("origin");
  const allowedOrigin =
    configuredOrigin === "*" || requestOrigin === configuredOrigin
      ? (requestOrigin ?? configuredOrigin)
      : configuredOrigin;
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-request-id",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Expose-Headers":
      "X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After",
    "Cache-Control": "no-store",
  };
}

async function recordTelemetry(
  supabase: SupabaseClient,
  telemetry: ReturnType<typeof parseClientTelemetry>,
  deploymentRegion: string,
  requestId: string,
) {
  if ("type" in telemetry && telemetry.type === "web-vital") {
    const { error } = await supabase.rpc("record_web_vital", {
      deployment_region: deploymentRegion,
      release_id: telemetry.releaseId,
      capability: telemetry.capability,
      metric_name: telemetry.name,
      metric_value: telemetry.value,
    });
    if (error) throw new Error("No se pudo agregar la métrica.");
    logEvent("info", "client.web_vital", {
      requestId, deploymentRegion, releaseId: telemetry.releaseId,
      name: telemetry.name, value: telemetry.value, rating: telemetry.rating,
      navigationType: telemetry.navigationType, capability: telemetry.capability,
    });
    return;
  }
  if ("type" in telemetry && telemetry.type === "operation-error") {
    logEvent("error", "client.operation_error", {
      requestId, deploymentRegion, releaseId: telemetry.releaseId,
      capability: telemetry.capability, code: telemetry.code,
      operationId: telemetry.operationId, retriable: telemetry.retriable,
    });
    return;
  }
  if ("type" in telemetry && telemetry.type === "activation") {
    logEvent("info", "client.activation", {
      requestId, deploymentRegion, releaseId: telemetry.releaseId,
      capability: telemetry.capability, event: telemetry.event,
      operationId: telemetry.operationId,
    });
    await recordActivationEvent(
      supabase,
      () =>
        createClient(Deno.env.get("SUPABASE_URL")!, supabaseSecretKey()),
      telemetry,
      { requestId, deploymentRegion },
    );
    return;
  }
  logEvent("error", "client.capability_error", {
    requestId,
    deploymentRegion,
    capability: telemetry.capability,
    releaseId: telemetry.releaseId,
  });
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const headers = responseHeaders(request);
  const deploymentRegion = Deno.env.get("DEPLOYMENT_REGION");
  let quota: RateLimitDecision | undefined;
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") {
    return Response.json(
      { requestId, error: "Método no permitido." },
      { status: 405, headers },
    );
  }
  if (Number(request.headers.get("content-length") ?? "0") > 2_048) {
    return Response.json(
      { requestId, error: "El cuerpo excede el límite." },
      { status: 413, headers },
    );
  }

  try {
    if (
      !deploymentRegion ||
      !/^[a-z0-9][a-z0-9._-]{2,63}$/u.test(deploymentRegion)
    ) {
      throw new Error("DEPLOYMENT_REGION no está configurada.");
    }
    const authorization = request.headers.get("Authorization");
    if (!authorization?.match(/^Bearer [^\s]+$/u)) {
      return Response.json(
        { requestId, error: "Sesión requerida." },
        { status: 401, headers },
      );
    }
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      supabasePublishableKey(),
      { global: { headers: { Authorization: authorization } } },
    );
    const user = await requireUserJwt(authorization);
    if (!user) {
      return Response.json(
        { requestId, error: "Sesión inválida." },
        { status: 401, headers },
      );
    }
    const localQuota = rateLimiter.consume(await sha256Hex(authorization));
    quota = localQuota;
    if (!localQuota.allowed) {
      const retryAfter = Math.max(
        1,
        Math.ceil((localQuota.resetAt - Date.now()) / 1000),
      );
      logEvent("warn", "client.telemetry_rejected", {
        requestId,
        deploymentRegion,
        reason: "rate_limited",
      });
      return Response.json(
        { requestId, error: "Cuota temporal agotada." },
        {
          status: 429,
          headers: {
            ...headers,
            ...rateLimitHeaders(localQuota),
            "Retry-After": String(retryAfter),
          },
        },
      );
    }
    const { data: distributedQuota, error: quotaError } = await supabase.rpc(
      "consume_client_telemetry_quota",
    );
    if (quotaError) {
      throw new Error("No se pudo verificar la cuota distribuida.");
    }
    quota = parseClientTelemetryQuota(distributedQuota);
    if (!quota.allowed) {
      const retryAfter = Math.max(
        1,
        Math.ceil((quota.resetAt - Date.now()) / 1000),
      );
      logEvent("warn", "client.telemetry_rejected", {
        requestId,
        deploymentRegion,
        reason: "rate_limited",
      });
      return Response.json(
        { requestId, error: "Cuota temporal agotada." },
        {
          status: 429,
          headers: {
            ...headers,
            ...rateLimitHeaders(quota),
            "Retry-After": String(retryAfter),
          },
        },
      );
    }
    const telemetry = parseClientTelemetry(await request.json());
    await recordTelemetry(supabase, telemetry, deploymentRegion, requestId);
    return Response.json(
      { requestId, accepted: true },
      { status: 202, headers: { ...headers, ...rateLimitHeaders(quota) } },
    );
  } catch (error) {
    const isInput = error instanceof TypeError;
    logEvent(isInput ? "warn" : "error", "client.telemetry_rejected", {
      requestId,
      deploymentRegion: deploymentRegion ?? "unconfigured",
      reason: isInput ? "invalid_contract" : "configuration_or_runtime",
    });
    return Response.json(
      {
        requestId,
        error: isInput ? errorMessage(error) : "No se registró la telemetría.",
      },
      {
        status: isInput ? 400 : 500,
        headers: { ...headers, ...rateLimitHeaders(quota) },
      },
    );
  }
});
