import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import {
  parseReadApiRequest,
  readApiLifecycleHeaders,
  READ_API_VERSION,
  ReadApiInputError,
  toPublicReadApiData,
  type ReadApiCall,
} from "../shared/read-api-contract";
import { createSandboxReadApiData } from "../shared/read-api-sandbox";

const databaseUrl = process.env.DATABASE_URL;
const expectedToken = process.env.LOAD_TEST_TOKEN;
const userId = process.env.LOAD_TEST_USER_ID;
const releaseInstanceId = process.env.RELEASE_INSTANCE_ID ?? "local";
if (!databaseUrl || !expectedToken || !userId) {
  throw new Error(
    "DATABASE_URL, LOAD_TEST_TOKEN and LOAD_TEST_USER_ID are required.",
  );
}

const port = Number(process.env.API_LOAD_PORT ?? "43171");
const poolSize = Number(process.env.API_POOL_SIZE ?? "20");
const statementTimeoutMs = Number(
  process.env.API_STATEMENT_TIMEOUT_MS ?? "250",
);
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error("API_LOAD_PORT is invalid.");
}
if (!Number.isInteger(poolSize) || poolSize < 1 || poolSize > 100) {
  throw new Error("API_POOL_SIZE must be between 1 and 100.");
}
if (
  !Number.isInteger(statementTimeoutMs) ||
  statementTimeoutMs < 50 ||
  statementTimeoutMs > 5000
) {
  throw new Error("API_STATEMENT_TIMEOUT_MS must be between 50 and 5000.");
}

const pool = new Pool({
  connectionString: databaseUrl,
  max: poolSize,
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 2_000,
});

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

async function executeCall(client: PoolClient, call: ReadApiCall) {
  switch (call.rpc) {
    case "portfolio_summary":
      return (await client.query("select public.portfolio_summary() as data"))
        .rows[0].data;
    case "client_risk_summary":
      return (await client.query("select public.client_risk_summary() as data"))
        .rows[0].data;
    case "search_invoice_page": {
      const args = call.args!;
      return (
        await client.query(
          `select public.search_invoice_page($1, $2, $3, $4, $5) as data`,
          [
            args.search_text,
            args.status_filter,
            args.cursor_due_at,
            args.cursor_id,
            args.page_size,
          ],
        )
      ).rows[0].data;
    }
    case "search_client_page": {
      const args = call.args!;
      return (
        await client.query(
          `select public.search_client_page($1, $2, $3, $4) as data`,
          [
            args.search_text,
            args.cursor_name_key,
            args.cursor_id,
            args.page_size,
          ],
        )
      ).rows[0].data;
    }
  }
}

function sendJson(
  response: import("node:http").ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store",
    ...readApiLifecycleHeaders(),
    "X-Release-Instance": releaseInstanceId,
    ...extraHeaders,
  });
  response.end(JSON.stringify(body));
}

function apiKeyHeaders(execution: ApiKeyExecution) {
  if (!execution.rateLimit) return {};
  return {
    "X-RateLimit-Limit": String(execution.rateLimit.limit),
    "X-RateLimit-Remaining": String(execution.rateLimit.remaining),
    "X-RateLimit-Reset": String(
      Math.ceil(new Date(execution.rateLimit.resetAt).getTime() / 1000),
    ),
  };
}

function apiKeyFailure(execution: ApiKeyExecution) {
  if (execution.status === "rate_limited") {
    return { status: 429, message: "Rate limit exceeded." };
  }
  if (execution.status === "forbidden") {
    return { status: 403, message: "Insufficient scope." };
  }
  if (execution.status === "not_found") {
    return { status: 404, message: "Resource not found." };
  }
  return { status: 401, message: "Unauthorized." };
}

function apiKeyResponseHeaders(execution: ApiKeyExecution) {
  const headers: Record<string, string> = {
    ...apiKeyHeaders(execution),
  };
  if (execution.apiEnvironment) {
    headers["X-API-Environment"] = execution.apiEnvironment;
  }
  if (execution.status === "rate_limited" && execution.rateLimit) {
    headers["Retry-After"] = String(
      Math.max(
        1,
        Math.ceil(
          (new Date(execution.rateLimit.resetAt).getTime() - Date.now()) /
            1000,
        ),
      ),
    );
  }
  return headers;
}

async function executeApiKeyRequest(
  client: PoolClient,
  call: ReadApiCall,
  bearer: string,
  response: import("node:http").ServerResponse,
  requestId: string,
): Promise<
  | { handled: true }
  | { handled: false; data: unknown; headers: Record<string, string> }
> {
  const keyHash = createHash("sha256").update(bearer).digest("hex");
  const execution = (
    await client.query(
      `select public.authorize_read_api_request($1, $2) as data`,
      [keyHash, call.resource],
    )
  ).rows[0].data as ApiKeyExecution;
  const headers = apiKeyResponseHeaders(execution);
  if (execution.status !== "ok") {
    const failure = apiKeyFailure(execution);
    await client.query("commit");
    sendJson(
      response,
      failure.status,
      { apiVersion: READ_API_VERSION, requestId, error: failure.message },
      headers,
    );
    return { handled: true };
  }
  if (execution.apiEnvironment === "sandbox" && execution.currency) {
    return {
      handled: false,
      data: createSandboxReadApiData(call, execution.currency, new Date()),
      headers,
    };
  }
  if (execution.apiEnvironment !== "production") {
    throw new Error("API key environment unavailable.");
  }
  await client.query("commit");
  await client.query("begin read only");
  await client.query("set local role service_role");
  await client.query(
    "select set_config('statement_timeout', $1, true)",
    [`${statementTimeoutMs}ms`],
  );
  const readExecution = (
    await client.query(
      `select public.execute_authorized_read_api_request(
        $1, $2, $3
      ) as data`,
      [execution.apiClientId, call.resource, call.args ?? {}],
    )
  ).rows[0].data as ApiKeyExecution;
  if (readExecution.status !== "ok") {
    const failure = apiKeyFailure(readExecution);
    await client.query("commit");
    sendJson(
      response,
      failure.status,
      { apiVersion: READ_API_VERSION, requestId, error: failure.message },
      headers,
    );
    return { handled: true };
  }
  return { handled: false, data: readExecution.data, headers };
}

const server = createServer(async (request, response) => {
  const requestId = request.headers["x-request-id"]?.toString() ?? crypto.randomUUID();
  if (request.url === "/health") {
    sendJson(response, 200, { ok: true, apiVersion: READ_API_VERSION });
    return;
  }
  if (request.method !== "GET") {
    sendJson(response, 405, { requestId, error: "Method not allowed." });
    return;
  }
  const bearer = request.headers.authorization?.match(/^Bearer ([^\s]+)$/u)?.[1];
  const jwtAuthenticated = bearer === expectedToken;
  const apiKeyAuthenticated = bearer?.startsWith("cc_live_") ?? false;
  if (!jwtAuthenticated && !apiKeyAuthenticated) {
    sendJson(response, 401, { requestId, error: "Unauthorized." });
    return;
  }

  const startedAt = performance.now();
  let client: PoolClient | undefined;
  try {
    const url = new URL(request.url ?? "/", `http://127.0.0.1:${port}`);
    const call = parseReadApiRequest(url);
    client = await pool.connect();
    await client.query(apiKeyAuthenticated ? "begin" : "begin read only");
    await client.query(
      apiKeyAuthenticated
        ? "set local role service_role"
        : "set local role authenticated",
    );
    await client.query(
      "select set_config('statement_timeout', $1, true)",
      [`${statementTimeoutMs}ms`],
    );
    const databaseStartedAt = performance.now();
    let data: unknown;
    let responseExtraHeaders: Record<string, string> = {};
    if (apiKeyAuthenticated) {
      const execution = await executeApiKeyRequest(
        client,
        call,
        bearer!,
        response,
        requestId,
      );
      if (execution.handled) return;
      data = execution.data;
      responseExtraHeaders = execution.headers;
    } else {
      await client.query(
        "select set_config('request.jwt.claim.sub', $1, true)",
        [userId],
      );
      data = await executeCall(client, call);
    }
    const databaseDurationMs = performance.now() - databaseStartedAt;
    await client.query("commit");
    const totalDurationMs = performance.now() - startedAt;
    sendJson(
      response,
      200,
      {
        apiVersion: READ_API_VERSION,
        requestId,
        data: toPublicReadApiData(call.resource, data),
      },
      {
        "Server-Timing":
          `db;dur=${databaseDurationMs.toFixed(2)}, ` +
          `total;dur=${totalDurationMs.toFixed(2)}`,
        ...responseExtraHeaders,
      },
    );
  } catch (error) {
    if (client) await client.query("rollback").catch(() => undefined);
    const isInput = error instanceof ReadApiInputError;
    sendJson(response, isInput ? 400 : 500, {
      apiVersion: READ_API_VERSION,
      requestId,
      error: isInput ? error.message : "Read request failed.",
    });
  } finally {
    client?.release();
  }
});

server.listen(port, "127.0.0.1", () => {
  process.stdout.write(
    `${JSON.stringify({
      event: "read_api.ready",
      port,
      poolSize,
      statementTimeoutMs,
      releaseInstanceId,
    })}\n`,
  );
});

async function shutdown() {
  server.close();
  await pool.end();
}
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
