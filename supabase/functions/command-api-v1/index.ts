import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  COMMAND_API_VERSION,
  CommandApiInputError,
  commandApiLifecycleHeaders,
  parseCommandApiRequest,
} from "../../../shared/command-api-contract.ts";
import {
  classifyCommandRpcError,
  commandApiCorsHeaders,
} from "../../../shared/command-api-response.ts";
import { logEvent } from "../_shared/observability.ts";
import { requireUserJwt } from "../_shared/require-auth.ts";
import { supabasePublishableKey } from "../_shared/supabase-keys.ts";

function corsHeaders(request: Request): Record<string, string> {
  return commandApiCorsHeaders(
    request.headers.get("origin"),
    Deno.env.get("COMMAND_API_ALLOWED_ORIGIN"),
  );
}

function responseHeaders(request: Request) {
  return {
    ...corsHeaders(request),
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, idempotency-key, x-request-id",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Expose-Headers":
      "X-API-Version, X-API-Major-Version, X-API-Lifecycle, " +
      "Deprecation, Sunset, Link, X-Request-Id, Server-Timing",
    "Cache-Control": "private, no-store",
    ...commandApiLifecycleHeaders(),
  };
}

function failure(
  requestId: string,
  code: string,
  message: string,
  status: number,
  headers: Record<string, string>,
) {
  return Response.json(
    {
      apiVersion: COMMAND_API_VERSION,
      requestId,
      error: { code, message },
    },
    { status, headers: { ...headers, "X-Request-Id": requestId } },
  );
}

async function commandRequestBody(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    throw new CommandApiInputError("Content-Type debe ser application/json.");
  }
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (declaredLength > 16_384) {
    throw new CommandApiInputError("El cuerpo supera 16 KiB.");
  }
  const bodyText = await request.text();
  if (new TextEncoder().encode(bodyText).byteLength > 16_384) {
    throw new CommandApiInputError("El cuerpo supera 16 KiB.");
  }
  try {
    return JSON.parse(bodyText) as unknown;
  } catch {
    throw new CommandApiInputError("El cuerpo JSON no es válido.");
  }
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const headers = responseHeaders(request);
  const startedAt = performance.now();
  const deploymentRegion = Deno.env.get("DEPLOYMENT_REGION") ?? "unknown";
  let resource: string | undefined;

  if (request.method === "OPTIONS") {
    if (Object.keys(corsHeaders(request)).length === 0) {
      return failure(
        requestId,
        "origin_forbidden",
        "El origen no está autorizado.",
        403,
        headers,
      );
    }
    return new Response("ok", { headers });
  }
  if (request.method !== "POST") {
    return failure(
      requestId,
      "method_not_allowed",
      "Método no permitido.",
      405,
      headers,
    );
  }

  const authorization = request.headers.get("Authorization");
  const bearer = authorization?.match(/^Bearer ([^\s]+)$/u)?.[1];
  if (!bearer || bearer.startsWith("cc_live_")) {
    return failure(
      requestId,
      "session_required",
      "Se requiere una sesión de usuario.",
      401,
      headers,
    );
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabasePublishableKey(),
    { global: { headers: { Authorization: authorization } } },
  );
  const user = await requireUserJwt(authorization);
  if (!user) {
    return failure(
      requestId,
      "invalid_session",
      "La sesión no es válida.",
      401,
      headers,
    );
  }

  try {
    const call = parseCommandApiRequest(
      new URL(request.url),
      request.headers.get("Idempotency-Key"),
      await commandRequestBody(request),
    );
    resource = call.resource;
    const result = await supabase.rpc(call.rpc, call.args);
    if (result.error) {
      const classified = classifyCommandRpcError(result.error);
      logEvent(
        classified.status >= 500 ? "error" : "warn",
        "command_api.rejected",
        {
          requestId,
          resource,
          deploymentRegion,
          status: classified.status,
          reason: classified.code,
          databaseCode: result.error.code,
          durationMs:
            Math.round((performance.now() - startedAt) * 100) / 100,
        },
      );
      return failure(
        requestId,
        classified.code,
        classified.message,
        classified.status,
        headers,
      );
    }
    const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
    logEvent("info", "command_api.completed", {
      requestId,
      resource,
      deploymentRegion,
      status: 201,
      durationMs,
    });
    return Response.json(
      {
        apiVersion: COMMAND_API_VERSION,
        requestId,
        data: result.data,
      },
      {
        status: 201,
        headers: {
          ...headers,
          "X-Request-Id": requestId,
          "Server-Timing": `total;dur=${durationMs}`,
        },
      },
    );
  } catch (error) {
    const inputError = error instanceof CommandApiInputError;
    const status = inputError ? 400 : 500;
    logEvent(inputError ? "warn" : "error", "command_api.failed", {
      requestId,
      resource,
      deploymentRegion,
      status,
      reason: inputError ? "invalid_input" : "unexpected_error",
      durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
    });
    return failure(
      requestId,
      inputError ? "invalid_input" : "command_failed",
      inputError ? error.message : "El comando no se completó.",
      status,
      headers,
    );
  }
});
