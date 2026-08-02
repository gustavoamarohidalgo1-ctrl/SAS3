import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import pg from "pg";
import {
  runRegionalTenantIsolationAssessment,
  type RpcProbe,
  type WriteProbe,
} from "./regional-tenant-isolation";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

function json<T>(name: string): T {
  try {
    return JSON.parse(required(name)) as T;
  } catch {
    throw new Error(`${name} must contain valid JSON.`);
  }
}

const tables = JSON.parse(
  readFileSync("config/tenant-isolation-tables.json", "utf8"),
) as string[];
const assessment = await runRegionalTenantIsolationAssessment({
  supabaseUrl: required("SUPABASE_URL"),
  readApiBaseUrl: required("READ_API_BASE_URL"),
  anonKey: required("SUPABASE_ANON_KEY"),
  apiKey: required("ISOLATION_API_KEY"),
  tenantA: {
    organizationId: required("ISOLATION_TENANT_A_ORGANIZATION_ID"),
    jwtToken: required("ISOLATION_TENANT_A_JWT"),
  },
  tenantB: {
    organizationId: required("ISOLATION_TENANT_B_ORGANIZATION_ID"),
    jwtToken: required("ISOLATION_TENANT_B_JWT"),
  },
  tables,
  expectedRlsTableCount: tables.length,
  writeProbes: json<WriteProbe[]>("ISOLATION_WRITE_PROBES_JSON"),
  rpcProbes: json<RpcProbe[]>("ISOLATION_RPC_PROBES_JSON"),
  source: process.env.ISOLATION_SOURCE ?? "regional-production-v1",
  environment:
    required("ISOLATION_ENVIRONMENT") as "staging" | "production",
  dataRegion: required("DEPLOYMENT_REGION"),
  assessmentId: required("ISOLATION_ASSESSMENT_ID"),
  evidenceUrl: required("ISOLATION_EVIDENCE_URL"),
  privilegedBypassReviewDigest: required(
    "PRIVILEGED_BYPASS_REVIEW_DIGEST",
  ),
  requestTimeoutMs: Number(
    process.env.ISOLATION_REQUEST_TIMEOUT_MS ?? "5000",
  ),
  allowProduction: process.env.ISOLATION_ALLOW_PRODUCTION === "true",
  allowInsecureLocal: process.env.ISOLATION_ALLOW_INSECURE_LOCAL === "true",
});

const targetClient = new pg.Client({
  connectionString: required("ISOLATION_TARGET_DATABASE_URL"),
  application_name: "cobraclaro-tenant-isolation-attestor",
});
await targetClient.connect();
let snapshot: {
  policyDigest: string;
  rlsTableCount: number;
  rlsEnabledTableCount: number;
} | undefined;
try {
  const snapshotResult = await targetClient.query<{
    snapshot: {
      policyDigest: string;
      rlsTableCount: number;
      rlsEnabledTableCount: number;
    };
  }>("select public.tenant_isolation_policy_snapshot() as snapshot");
  const deployedSnapshot = snapshotResult.rows[0]?.snapshot;
  if (
    !deployedSnapshot ||
    Number(deployedSnapshot.rlsTableCount) !== assessment.rlsTableCount ||
    Number(deployedSnapshot.rlsEnabledTableCount) !== assessment.rlsTableCount
  ) {
    throw new Error(
      "The deployed RLS inventory does not match the exercised table manifest.",
    );
  }
  snapshot = deployedSnapshot;
} finally {
  await targetClient.end();
}
if (!snapshot) throw new Error("The deployed RLS snapshot is unavailable.");

const policyDigest = createHash("sha256")
  .update(
    `${snapshot.policyDigest}:${required("PRIVILEGED_BYPASS_REVIEW_DIGEST")}`,
  )
  .digest("hex");
const evidenceClient = new pg.Client({
  connectionString: required("ISOLATION_EVIDENCE_DATABASE_URL"),
  application_name: "cobraclaro-tenant-isolation-publisher",
});
await evidenceClient.connect();
try {
  const recorded = await evidenceClient.query<{ evidence: unknown }>(
    `select public.record_tenant_isolation_evidence(
      $1, $2, $3, $4, $5, $6, $7, $8, $9,
      $10, $11, $12, $13, $14, $15, $16
    ) as evidence`,
    [
      assessment.source,
      assessment.environment,
      assessment.dataRegion,
      assessment.assessmentId,
      policyDigest,
      assessment.rlsTableCount,
      assessment.testedTableCount,
      assessment.testedRpcCount,
      assessment.tenantPairCount,
      assessment.unauthorizedReadCount,
      assessment.unauthorizedWriteCount,
      assessment.unauthorizedFinancialMutationCount,
      assessment.privilegedBypassReviewed,
      assessment.apiTenantSelectorRejected,
      assessment.evidenceUrl,
      assessment.observedAt,
    ],
  );
  process.stdout.write(
    `${JSON.stringify({
      ...assessment,
      policyDigest,
      evidence: recorded.rows[0]?.evidence,
    })}\n`,
  );
} finally {
  await evidenceClient.end();
}

if (assessment.assessmentStatus !== "healthy") process.exitCode = 1;
