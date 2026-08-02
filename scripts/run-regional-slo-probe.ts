import { runRegionalSloProbe } from "./regional-slo-probe";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

const result = await runRegionalSloProbe({
  apiBaseUrl: required("API_BASE_URL"),
  ingestUrl: required("SLO_INGEST_URL"),
  jwtToken: required("SLO_PROBE_JWT"),
  apiKey: required("SLO_PROBE_API_KEY"),
  ingestSecret: required("SLO_INGEST_SHARED_SECRET"),
  source: process.env.SLO_PROBE_SOURCE ?? "regional-production-v1",
  countryCode: required("SLO_PROBE_COUNTRY"),
  deploymentRegion: required("DEPLOYMENT_REGION"),
  evidenceUrl: required("SLO_EVIDENCE_URL"),
  requestsPerSeries: Number(process.env.SLO_REQUESTS_PER_SERIES ?? "20"),
  requestTimeoutMs: Number(process.env.SLO_REQUEST_TIMEOUT_MS ?? "5000"),
  allowInsecureLocal: process.env.SLO_ALLOW_INSECURE_LOCAL === "true",
});

const { measurements: _measurements, ingestion: _ingestion, ...summary } = result;
void _measurements;
void _ingestion;
process.stdout.write(`${JSON.stringify(summary)}\n`);
