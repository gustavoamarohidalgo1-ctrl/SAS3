import {
  READ_API_LIFECYCLE,
  READ_API_VERSION,
} from "../shared/read-api-contract";

const baseUrl = process.env.API_BASE_URL;
const jwtToken = process.env.LOAD_TEST_TOKEN;
const apiKey = process.env.LOAD_TEST_API_KEY;
const limitedApiKey = process.env.LOAD_TEST_LIMITED_API_KEY;
const token = apiKey ?? jwtToken;
if (!baseUrl || !token || !jwtToken) {
  throw new Error("API_BASE_URL and LOAD_TEST_TOKEN are required.");
}

const requestCount = Number(process.env.HTTP_REQUESTS ?? "600");
const concurrency = Number(process.env.HTTP_CONCURRENCY ?? "20");
const warmupRequests = Number(process.env.HTTP_WARMUP_REQUESTS ?? "40");
const p95ThresholdMs = Number(process.env.HTTP_P95_THRESHOLD_MS ?? "300");
const p99ThresholdMs = Number(process.env.HTTP_P99_THRESHOLD_MS ?? "600");
const requestTimeoutMs = Number(process.env.HTTP_REQUEST_TIMEOUT_MS ?? "2000");
for (const [name, value] of Object.entries({
  requestCount,
  concurrency,
  warmupRequests,
  p95ThresholdMs,
  p99ThresholdMs,
  requestTimeoutMs,
})) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} is invalid.`);
}
if (concurrency > 200 || requestCount < concurrency) {
  throw new Error("Concurrency must be <= 200 and <= request count.");
}

const scenarios = [
  { name: "portfolio", path: "/v1/portfolio" },
  { name: "client-risks", path: "/v1/client-risks" },
  { name: "invoice-page", path: "/v1/invoices?pageSize=50" },
  {
    name: "invoice-search",
    path: "/v1/invoices?search=Scale%20client%2017&pageSize=50",
  },
  { name: "client-page", path: "/v1/clients?pageSize=24" },
  {
    name: "client-search",
    path: "/v1/clients?search=Scale%20client%2017&pageSize=24",
  },
] as const;

interface Sample {
  scenario: string;
  elapsedMs: number;
  ok: boolean;
  error?: string;
}

let quotaConcurrencyEvidence:
  | { requests: number; accepted: number; rateLimited: number }
  | undefined;

async function oneRequest(index: number): Promise<Sample> {
  const scenario = scenarios[index % scenarios.length];
  const startedAt = performance.now();
  try {
    const response = await fetch(`${baseUrl}${scenario.path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "X-Request-Id": `load-${index}-${crypto.randomUUID()}`,
      },
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
    const body = (await response.json()) as Record<string, unknown>;
    const valid =
      response.status === 200 &&
      response.headers.get("x-api-version") === READ_API_VERSION &&
      response.headers.get("x-api-major-version") ===
        String(READ_API_LIFECYCLE.majorVersion) &&
      response.headers.get("x-api-lifecycle") ===
        READ_API_LIFECYCLE.status &&
      body.apiVersion === READ_API_VERSION &&
      typeof body.requestId === "string" &&
      body.data != null;
    return {
      scenario: scenario.name,
      elapsedMs: performance.now() - startedAt,
      ok: valid,
      error: valid ? undefined : `HTTP ${response.status} or invalid envelope`,
    };
  } catch (error) {
    return {
      scenario: scenario.name,
      elapsedMs: performance.now() - startedAt,
      ok: false,
      error: error instanceof Error ? error.message : "Request failed",
    };
  }
}

async function runRequests(count: number, workers: number) {
  const samples: Sample[] = [];
  let nextIndex = 0;
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (true) {
        const index = nextIndex++;
        if (index >= count) return;
        samples.push(await oneRequest(index));
      }
    }),
  );
  return samples;
}

function percentile(values: number[], fraction: number) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? 0;
}

function summary(samples: Sample[]) {
  const elapsed = samples.map((sample) => sample.elapsedMs);
  return {
    requests: samples.length,
    errors: samples.filter((sample) => !sample.ok).length,
    averageMs:
      Math.round(
        (elapsed.reduce((total, value) => total + value, 0) / elapsed.length) *
          100,
      ) / 100,
    p50Ms: Math.round(percentile(elapsed, 0.5) * 100) / 100,
    p95Ms: Math.round(percentile(elapsed, 0.95) * 100) / 100,
    p99Ms: Math.round(percentile(elapsed, 0.99) * 100) / 100,
    maximumMs: Math.round(Math.max(...elapsed) * 100) / 100,
  };
}

async function verifyBaseHttpContract() {
  const unauthorized = await fetch(`${baseUrl}/v1/portfolio`);
  if (unauthorized.status !== 401) {
    throw new Error("The API accepted a request without authentication.");
  }
  const forbiddenTenantSelector = await fetch(
    `${baseUrl}/v1/invoices?organizationId=another-organization`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (forbiddenTenantSelector.status !== 400) {
    throw new Error("The API accepted an organization selector.");
  }

  const jwtResponse = await fetch(`${baseUrl}/v1/portfolio`, {
    headers: { Authorization: `Bearer ${jwtToken}` },
  });
  if (jwtResponse.status !== 200) {
    throw new Error("JWT authentication failed its compatibility check.");
  }
  if (
    jwtResponse.headers.get("x-api-version") !== READ_API_VERSION ||
    jwtResponse.headers.get("x-api-major-version") !==
      String(READ_API_LIFECYCLE.majorVersion) ||
    jwtResponse.headers.get("x-api-lifecycle") !== READ_API_LIFECYCLE.status
  ) {
    throw new Error("The API did not expose its lifecycle contract.");
  }
}

async function verifyApiKeyContract() {
  if (!apiKey) return;
  const response = await fetch(`${baseUrl}/v1/portfolio`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (
    response.status !== 200 ||
    response.headers.get("x-api-environment") !== "production" ||
    !/^\d+$/u.test(response.headers.get("x-ratelimit-limit") ?? "") ||
    !/^\d+$/u.test(response.headers.get("x-ratelimit-remaining") ?? "") ||
    !/^\d+$/u.test(response.headers.get("x-ratelimit-reset") ?? "")
  ) {
    throw new Error("API key authentication did not expose its quota.");
  }
}

async function verifyConcurrentQuota() {
  if (!limitedApiKey) return;
  const millisecondsIntoMinute = Date.now() % 60_000;
  if (millisecondsIntoMinute > 55_000) {
    await new Promise((resolve) =>
      setTimeout(resolve, 60_250 - millisecondsIntoMinute),
    );
  }
  const quotaResponses = await Promise.all(
    Array.from({ length: 20 }, () =>
      fetch(`${baseUrl}/v1/portfolio`, {
        headers: { Authorization: `Bearer ${limitedApiKey}` },
      }),
    ),
  );
  const accepted = quotaResponses.filter((response) => response.status === 200);
  const limited = quotaResponses.filter((response) => response.status === 429);
  const invalidAccepted = accepted.some(
    (response) => response.headers.get("x-api-environment") !== "sandbox",
  );
  const invalidLimited = limited.some(
    (response) =>
      response.headers.get("x-ratelimit-remaining") !== "0" ||
      !/^\d+$/u.test(response.headers.get("retry-after") ?? ""),
  );
  if (
    accepted.length !== 10 ||
    limited.length !== 10 ||
    invalidAccepted ||
    invalidLimited
  ) {
    throw new Error(
      `Concurrent quota was not exact: ${accepted.length} accepted, ` +
        `${limited.length} limited.`,
    );
  }
  const sandboxEnvelope = (await accepted[0].clone().json()) as {
    data?: { sandbox?: boolean; notice?: string };
  };
  if (
    sandboxEnvelope.data?.sandbox !== true ||
    !sandboxEnvelope.data.notice?.includes("sintéticos")
  ) {
    throw new Error("The sandbox credential returned authoritative data.");
  }
  quotaConcurrencyEvidence = {
    requests: quotaResponses.length,
    accepted: accepted.length,
    rateLimited: limited.length,
  };
}

function pageItemId(
  resource: "invoices" | "clients",
  item: Record<string, unknown> | undefined,
) {
  return resource === "clients"
    ? (item?.client as Record<string, unknown> | undefined)?.id
    : item?.id;
}

async function verifyPagination() {
  for (const resource of ["invoices", "clients"] as const) {
    const firstResponse = await fetch(`${baseUrl}/v1/${resource}?pageSize=1`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const firstEnvelope = (await firstResponse.json()) as {
      data?: { items?: Array<Record<string, unknown>>; nextCursor?: unknown };
    };
    const cursor = firstEnvelope.data?.nextCursor;
    if (
      firstResponse.status !== 200 ||
      typeof cursor !== "string" ||
      cursor.includes("{")
    ) {
      throw new Error(`${resource} did not return an opaque cursor.`);
    }
    const secondResponse = await fetch(
      `${baseUrl}/v1/${resource}?pageSize=1&cursor=${encodeURIComponent(cursor)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const secondEnvelope = (await secondResponse.json()) as {
      data?: { items?: Array<Record<string, unknown>> };
    };
    const firstItem = firstEnvelope.data?.items?.[0];
    const secondItem = secondEnvelope.data?.items?.[0];
    const firstId = pageItemId(resource, firstItem);
    const secondId = pageItemId(resource, secondItem);
    if (
      secondResponse.status !== 200 ||
      typeof firstId !== "string" ||
      typeof secondId !== "string" ||
      firstId === secondId
    ) {
      throw new Error(`${resource} cursor did not advance the page.`);
    }
  }
}

async function verifyHttpContract() {
  await verifyBaseHttpContract();
  await verifyApiKeyContract();
  await verifyConcurrentQuota();
  await verifyPagination();
}

await verifyHttpContract();
await runRequests(warmupRequests, Math.min(concurrency, warmupRequests));
const startedAt = performance.now();
const samples = await runRequests(requestCount, concurrency);
const durationSeconds = (performance.now() - startedAt) / 1000;
const overall = summary(samples);
const byScenario = Object.fromEntries(
  scenarios.map((scenario) => [
    scenario.name,
    summary(samples.filter((sample) => sample.scenario === scenario.name)),
  ]),
);
const result = {
  status:
    overall.errors === 0 &&
    overall.p95Ms <= p95ThresholdMs &&
    overall.p99Ms <= p99ThresholdMs
      ? "passed"
      : "failed",
  concurrency,
  authenticationType: apiKey ? "api_key" : "jwt",
  quotaConcurrency: quotaConcurrencyEvidence,
  durationSeconds: Math.round(durationSeconds * 100) / 100,
  throughputPerSecond:
    Math.round((requestCount / durationSeconds) * 100) / 100,
  thresholds: { p95ThresholdMs, p99ThresholdMs },
  overall,
  byScenario,
  firstErrors: samples
    .filter((sample) => !sample.ok)
    .slice(0, 5)
    .map((sample) => sample.error),
};
process.stdout.write(`${JSON.stringify(result)}\n`);
if (result.status !== "passed") process.exitCode = 1;
