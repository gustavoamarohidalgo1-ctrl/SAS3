import {
  READ_API_LIFECYCLE,
  READ_API_VERSION,
} from "../shared/read-api-contract";

const resources = [
  "portfolio",
  "client-risks",
  "invoices",
  "clients",
] as const;
const authentications = ["jwt", "api_key"] as const;
const expectedRegions: Record<string, string> = {
  PE: "south-america-west",
  CO: "south-america-west",
  EC: "south-america-west",
  CL: "south-america-west",
  MX: "north-america",
};

type Resource = (typeof resources)[number];
type AuthenticationType = (typeof authentications)[number];

export interface RegionalSloProbeConfig {
  apiBaseUrl: string;
  ingestUrl: string;
  jwtToken: string;
  apiKey: string;
  ingestSecret: string;
  source: string;
  countryCode: string;
  deploymentRegion: string;
  evidenceUrl: string;
  requestsPerSeries: number;
  requestTimeoutMs: number;
  allowInsecureLocal?: boolean;
}

export interface SloMeasurement {
  source: string;
  countryCode: string;
  deploymentRegion: string;
  resource: Resource;
  authenticationType: AuthenticationType;
  windowStart: string;
  windowEnd: string;
  requestCount: number;
  successCount: number;
  rejectedCount: number;
  serverErrorCount: number;
  timeoutCount: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  evidenceUrl: string;
}

interface SeriesSample {
  elapsedMs: number;
  outcome: "success" | "rejected" | "server_error" | "timeout";
}

function validateUrl(value: string, name: string, allowInsecureLocal: boolean) {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL.`);
  }
  const local =
    parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  if (parsed.protocol !== "https:" && !(allowInsecureLocal && local)) {
    throw new Error(`${name} must use HTTPS.`);
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error(`${name} cannot contain credentials, query or fragment.`);
  }
  return parsed.toString().replace(/\/$/u, "");
}

export function validateRegionalSloProbeConfig(config: RegionalSloProbeConfig) {
  const allowInsecureLocal = config.allowInsecureLocal === true;
  const apiBaseUrl = validateUrl(
    config.apiBaseUrl,
    "apiBaseUrl",
    allowInsecureLocal,
  );
  const ingestUrl = validateUrl(
    config.ingestUrl,
    "ingestUrl",
    allowInsecureLocal,
  );
  if (!/^[a-z0-9][a-z0-9._-]{2,63}$/u.test(config.source)) {
    throw new Error("source is invalid.");
  }
  if (!(config.countryCode in expectedRegions)) {
    throw new Error("countryCode is invalid.");
  }
  if (expectedRegions[config.countryCode] !== config.deploymentRegion) {
    throw new Error("deploymentRegion does not match countryCode.");
  }
  if (!config.jwtToken || !config.apiKey || !config.ingestSecret) {
    throw new Error("Probe credentials are required.");
  }
  if (
    !Number.isInteger(config.requestsPerSeries) ||
    config.requestsPerSeries < 1 ||
    config.requestsPerSeries > 1000
  ) {
    throw new Error("requestsPerSeries must be between 1 and 1000.");
  }
  if (
    !Number.isInteger(config.requestTimeoutMs) ||
    config.requestTimeoutMs < 100 ||
    config.requestTimeoutMs > 30_000
  ) {
    throw new Error("requestTimeoutMs must be between 100 and 30000.");
  }
  if (
    config.evidenceUrl.length > 1000 ||
    (!config.evidenceUrl.startsWith("https://") &&
      !config.evidenceUrl.startsWith("ci://"))
  ) {
    throw new Error("evidenceUrl is invalid.");
  }
  return { ...config, apiBaseUrl, ingestUrl };
}

function percentile(values: number[], fraction: number) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? 0;
}

function rounded(value: number) {
  return Math.round(value * 100) / 100;
}

async function collectSeries(
  config: ReturnType<typeof validateRegionalSloProbeConfig>,
  resource: Resource,
  authenticationType: AuthenticationType,
  fetchImplementation: typeof fetch,
) {
  const samples: SeriesSample[] = [];
  const token =
    authenticationType === "jwt" ? config.jwtToken : config.apiKey;
  const suffix =
    resource === "invoices" || resource === "clients" ? "?pageSize=1" : "";
  for (let index = 0; index < config.requestsPerSeries; index += 1) {
    const startedAt = performance.now();
    try {
      const response = await fetchImplementation(
        `${config.apiBaseUrl}/v1/${resource}${suffix}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "X-Request-Id":
              `slo-${config.countryCode}-${resource}-${authenticationType}-` +
              `${crypto.randomUUID()}`,
          },
          signal: AbortSignal.timeout(config.requestTimeoutMs),
        },
      );
      let validEnvelope = false;
      if (response.status >= 200 && response.status < 300) {
        try {
          const body = (await response.json()) as {
            apiVersion?: string;
            requestId?: string;
            data?: unknown;
          };
          validEnvelope =
            response.headers.get("x-api-version") === READ_API_VERSION &&
            response.headers.get("x-api-lifecycle") ===
              READ_API_LIFECYCLE.status &&
            (authenticationType !== "api_key" ||
              response.headers.get("x-api-environment") === "production") &&
            body.apiVersion === READ_API_VERSION &&
            typeof body.requestId === "string" &&
            body.data != null;
        } catch {
          validEnvelope = false;
        }
      }
      const outcome: SeriesSample["outcome"] =
        response.status >= 400 && response.status < 500
          ? "rejected"
          : response.status >= 500 || !validEnvelope
            ? "server_error"
            : "success";
      samples.push({ elapsedMs: performance.now() - startedAt, outcome });
    } catch (error) {
      const timedOut =
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError");
      samples.push({
        elapsedMs: performance.now() - startedAt,
        outcome: timedOut ? "timeout" : "server_error",
      });
    }
  }
  return samples;
}

export async function runRegionalSloProbe(
  input: RegionalSloProbeConfig,
  fetchImplementation: typeof fetch = fetch,
) {
  const config = validateRegionalSloProbeConfig(input);
  const windowStart = new Date();
  const collected = await Promise.all(
    resources.flatMap((resource) =>
      authentications.map(async (authenticationType) => ({
        resource,
        authenticationType,
        samples: await collectSeries(
          config,
          resource,
          authenticationType,
          fetchImplementation,
        ),
      })),
    ),
  );
  const windowEnd = new Date();
  if (windowEnd.getTime() - windowStart.getTime() > 3_600_000) {
    throw new Error("Regional probe exceeded the one-hour SLI window.");
  }

  const measurements: SloMeasurement[] = collected.map(
    ({ resource, authenticationType, samples }) => {
      const elapsed = samples.map((sample) => sample.elapsedMs);
      const count = (outcome: SeriesSample["outcome"]) =>
        samples.filter((sample) => sample.outcome === outcome).length;
      return {
        source: config.source,
        countryCode: config.countryCode,
        deploymentRegion: config.deploymentRegion,
        resource,
        authenticationType,
        windowStart: windowStart.toISOString(),
        windowEnd: windowEnd.toISOString(),
        requestCount: samples.length,
        successCount: count("success"),
        rejectedCount: count("rejected"),
        serverErrorCount: count("server_error"),
        timeoutCount: count("timeout"),
        p50Ms: rounded(percentile(elapsed, 0.5)),
        p95Ms: rounded(percentile(elapsed, 0.95)),
        p99Ms: rounded(percentile(elapsed, 0.99)),
        evidenceUrl: config.evidenceUrl,
      };
    },
  );

  const ingestion = await Promise.all(
    measurements.map(async (measurement) => {
      const response = await fetchImplementation(config.ingestUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-SLO-Ingest-Secret": config.ingestSecret,
          "X-Request-Id": `slo-ingest-${crypto.randomUUID()}`,
        },
        body: JSON.stringify(measurement),
        signal: AbortSignal.timeout(config.requestTimeoutMs),
      });
      if (response.status !== 200 && response.status !== 201) {
        throw new Error(
          `SLI ingestion failed for ${measurement.resource}/` +
            `${measurement.authenticationType}: HTTP ${response.status}.`,
        );
      }
      return {
        resource: measurement.resource,
        authenticationType: measurement.authenticationType,
        status: response.status,
      };
    }),
  );
  return {
    status: "passed" as const,
    source: config.source,
    countryCode: config.countryCode,
    deploymentRegion: config.deploymentRegion,
    series: measurements.length,
    requests: measurements.reduce(
      (total, measurement) => total + measurement.requestCount,
      0,
    ),
    successes: measurements.reduce(
      (total, measurement) => total + measurement.successCount,
      0,
    ),
    rejected: measurements.reduce(
      (total, measurement) => total + measurement.rejectedCount,
      0,
    ),
    serverErrors: measurements.reduce(
      (total, measurement) => total + measurement.serverErrorCount,
      0,
    ),
    timeouts: measurements.reduce(
      (total, measurement) => total + measurement.timeoutCount,
      0,
    ),
    worstP95Ms: Math.max(...measurements.map((value) => value.p95Ms)),
    windowStart: windowStart.toISOString(),
    windowEnd: windowEnd.toISOString(),
    ingestion,
    measurements,
  };
}
