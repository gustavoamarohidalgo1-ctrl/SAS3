import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  parseReadApiRequest,
  readApiLifecycleHeaders,
  READ_API_VERSION,
  ReadApiInputError,
  toPublicReadApiData,
} from "../../../shared/read-api-contract.ts";
import { createSandboxReadApiData } from "../../../shared/read-api-sandbox.ts";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import {
  supabasePublishableKey,
  supabaseSecretKey,
} from "../_shared/supabase-keys.ts";

interface ApiKeyExecution {
  status:
    | "ok"
    | "unauthorized"
    | "forbidden"
    | "rate_limited"
    | "not_found"
    | "sandbox";
  apiClientId?: string;
  apiEnvironment?: "sandbox" | "production";
  currency?: string;
  data?: unknown;
  rateLimit?: {
    limit: number;
    remaining: number;
    resetAt: string;
  };
}

function responseHeaders(request: Request) {
  const configuredOrigin = Deno.env.get("READ_API_ALLOWED_ORIGIN") ?? "*";
  const requestOrigin = request.headers.get("origin");
  const allowedOrigin =
    configuredOrigin === "*" || requestOrigin === configuredOrigin
      ? (requestOrigin ?? configuredOrigin)
      : configuredOrigin;
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-request-id",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Expose-Headers":
      "X-API-Version, X-API-Major-Version, X-API-Lifecycle, " +
      "X-API-Environment, Deprecation, Sunset, Link, X-RateLimit-Limit, " +
      "X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After, Server-Timing",
    "Cache-Control": "private, no-store",
    ...readApiLifecycleHeaders(),
  };
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function rateLimitHeaders(execution: ApiKeyExecution) {
  if (!execution.rateLimit) return {};
  const resetAt = new Date(execution.rateLimit.resetAt);
  return {
    "X-RateLimit-Limit": String(execution.rateLimit.limit),
    "X-RateLimit-Remaining": String(execution.rateLimit.remaining),
    "X-RateLimit-Reset": String(Math.ceil(resetAt.getTime() / 1000)),
  };
}

function apiEnvironmentHeaders(execution?: ApiKeyExecution) {
  return execution?.apiEnvironment
    ? { "X-API-Environment": execution.apiEnvironment }
    : {};
}

function apiKeyFailure(execution: ApiKeyExecution) {
  switch (execution.status) {
    case "rate_limited":
      return { status: 429, message: "Cuota temporal agotada." };
    case "forbidden":
      return {
        status: 403,
        message: "La credencial no autoriza este recurso.",
      };
    case "not_found":
      return { status: 404, message: "El recurso de lectura no existe." };
    default:
      return { status: 401, message: "Credencial inválida." };
  }
}

function retryAfterHeaders(execution: ApiKeyExecution, status: number) {
  if (status !== 429 || !execution.rateLimit) return {};
  return {
    "Retry-After": String(
      Math.max(
        1,
        Math.ceil(
          (new Date(execution.rateLimit.resetAt).getTime() - Date.now()) /
            1000,
        ),
      ),
    ),
  };
}

async function executeApiKeyRead(
  bearer: string,
  call: ReturnType<typeof parseReadApiRequest>,
): Promise<ApiKeyExecution> {
  const serviceClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabaseSecretKey(),
  );
  const { data: authorizationData, error: authorizationError } =
    await serviceClient.rpc("authorize_read_api_request", {
      key_hash_hex: await sha256Hex(bearer),
      requested_resource: call.resource,
    });
  if (authorizationError) throw authorizationError;
  const execution = authorizationData as ApiKeyExecution;
  if (execution.status !== "ok") return execution;
  if (execution.apiEnvironment === "sandbox" && execution.currency) {
    return {
      ...execution,
      data: createSandboxReadApiData(call, execution.currency, new Date()),
    };
  }
  if (execution.apiEnvironment !== "production") {
    throw new Error("API key environment unavailable.");
  }
  const { data: readData, error: readError } = await serviceClient.rpc(
    "execute_authorized_read_api_request",
    {
      requested_api_client_id: execution.apiClientId,
      requested_resource: call.resource,
      request_args: call.args ?? {},
    },
  );
  if (readError) throw readError;
  const readExecution = readData as ApiKeyExecution;
  return readExecution.status === "ok"
    ? { ...execution, data: readExecution.data }
    : {
        ...readExecution,
        apiClientId: execution.apiClientId,
        apiEnvironment: execution.apiEnvironment,
        currency: execution.currency,
        rateLimit: execution.rateLimit,
      };
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const headers = responseHeaders(request);
  const deploymentRegion = Deno.env.get("DEPLOYMENT_REGION") ?? "unknown";
  const startedAt = performance.now();
  let resource: string | undefined;
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "GET") {
    logEvent("info", "read_api.rejected", {
      requestId,
      deploymentRegion,
      status: 405,
      reason: "method_not_allowed",
      durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
    });
    return Response.json(
      { apiVersion: READ_API_VERSION, requestId, error: "Método no permitido." },
      { status: 405, headers },
    );
  }

  try {
    const authorization = request.headers.get("Authorization");
    const bearer = authorization?.match(/^Bearer ([^\s]+)$/u)?.[1];
    if (!bearer) {
      logEvent("info", "read_api.rejected", {
        requestId,
        deploymentRegion,
        status: 401,
        reason: "missing_credential",
        durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
      });
      return Response.json(
        { apiVersion: READ_API_VERSION, requestId, error: "Sesión requerida." },
        { status: 401, headers },
      );
    }
    const call = parseReadApiRequest(new URL(request.url));
    resource = call.resource;
    let data: unknown;
    let apiClientId: string | undefined;
    let execution: ApiKeyExecution | undefined;

    if (bearer.startsWith("cc_live_")) {
      execution = await executeApiKeyRead(bearer, call);
      const limitHeaders = rateLimitHeaders(execution);
      const environmentHeaders = apiEnvironmentHeaders(execution);
      if (execution.status !== "ok") {
        const { status, message } = apiKeyFailure(execution);
        logEvent(status === 429 ? "warn" : "info", "read_api.rejected", {
          requestId,
          apiClientId: execution.apiClientId,
          authenticationType: "api_key",
          resource: call.resource,
          deploymentRegion,
          status,
          reason: execution.status,
          durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
        });
        return Response.json(
          {
            apiVersion: READ_API_VERSION,
            requestId,
            error: message,
          },
          {
            status,
            headers: {
              ...headers,
              ...environmentHeaders,
              ...limitHeaders,
              ...retryAfterHeaders(execution, status),
            },
          },
        );
      }
      data = execution.data;
      apiClientId = execution.apiClientId;
    } else {
      const supabase = createClient(
        Deno.env.get("SUPABASE_URL")!,
        supabasePublishableKey(),
        { global: { headers: { Authorization: authorization } } },
      );
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) {
        logEvent("info", "read_api.rejected", {
          requestId,
          authenticationType: "jwt",
          resource: call.resource,
          deploymentRegion,
          status: 401,
          reason: "invalid_session",
          durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
        });
        return Response.json(
          { apiVersion: READ_API_VERSION, requestId, error: "Sesión inválida." },
          { status: 401, headers },
        );
      }
      const rpcResponse = await supabase.rpc(call.rpc, call.args);
      if (rpcResponse.error) throw rpcResponse.error;
      data = rpcResponse.data;
    }

    const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
    logEvent("info", "read_api.completed", {
      requestId,
      apiClientId,
      authenticationType: apiClientId ? "api_key" : "jwt",
      resource: call.resource,
      deploymentRegion,
      status: 200,
      durationMs,
    });
    return Response.json(
      {
        apiVersion: READ_API_VERSION,
        requestId,
        data: toPublicReadApiData(call.resource, data),
      },
      {
        status: 200,
        headers: {
          ...headers,
          ...apiEnvironmentHeaders(execution),
          ...rateLimitHeaders(execution ?? { status: "ok" }),
          "Server-Timing": `total;dur=${durationMs}`,
        },
      },
    );
  } catch (error) {
    const inputError = error instanceof ReadApiInputError;
    const status = inputError ? 400 : 500;
    logEvent(inputError ? "warn" : "error", "read_api.failed", {
      requestId,
      resource,
      deploymentRegion,
      status,
      durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
      error: errorMessage(error),
    });
    return Response.json(
      {
        apiVersion: READ_API_VERSION,
        requestId,
        error: inputError ? errorMessage(error) : "La consulta no se completó.",
      },
      { status, headers },
    );
  }
});
