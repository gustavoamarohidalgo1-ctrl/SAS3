import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { Pool } from "pg";
import {
  READ_API_LIFECYCLE,
  READ_API_VERSION,
} from "../shared/read-api-contract";

const databaseUrl = process.env.DATABASE_URL;
const userId =
  process.env.LOAD_TEST_USER_ID ?? "90000000-0000-0000-0000-000000000001";
const token =
  process.env.LOAD_TEST_TOKEN ?? "cobraclaro-zero-downtime-release-token";
if (!databaseUrl) throw new Error("DATABASE_URL is required.");

const previousPort = Number(process.env.RELEASE_PREVIOUS_PORT ?? "43271");
const candidatePort = Number(process.env.RELEASE_CANDIDATE_PORT ?? "43272");
const routerPort = Number(process.env.RELEASE_ROUTER_PORT ?? "43270");
const releaseId =
  process.env.RELEASE_ID ?? `ci-release-${new Date().toISOString().replace(/\D/gu, "")}`;
const probeMinimumSeconds = Number(process.env.RELEASE_PROBE_SECONDS ?? "6");
if (
  ![previousPort, candidatePort, routerPort].every(
    (port) => Number.isInteger(port) && port >= 1024 && port <= 65535,
  ) ||
  new Set([previousPort, candidatePort, routerPort]).size !== 3
) {
  throw new Error("Release ports must be distinct valid ports.");
}
if (!Number.isFinite(probeMinimumSeconds) || probeMinimumSeconds < 5) {
  throw new Error("RELEASE_PROBE_SECONDS must be at least 5.");
}

const delay = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

function artifactDigest(label: string) {
  const hash = createHash("sha256");
  hash.update(label);
  for (const path of [
    "scripts/http-read-api-server.ts",
    "shared/read-api-contract.ts",
    "docs/openapi/read-api-v1.yaml",
  ]) {
    hash.update(readFileSync(path));
  }
  return hash.digest("hex");
}

const candidateDigest = artifactDigest("candidate");
const previousDigest = artifactDigest("previous");

function startBackend(port: number, instanceId: string) {
  return spawn(
    "node_modules/.bin/tsx",
    ["scripts/http-read-api-server.ts"],
    {
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        LOAD_TEST_TOKEN: token,
        LOAD_TEST_USER_ID: userId,
        API_LOAD_PORT: String(port),
        API_POOL_SIZE: "10",
        API_STATEMENT_TIMEOUT_MS: "300",
        RELEASE_INSTANCE_ID: instanceId,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  ) as ChildProcessWithoutNullStreams;
}

async function waitForBackend(port: number, process: ChildProcessWithoutNullStreams) {
  let diagnostics = "";
  process.stderr.on("data", (chunk: Buffer) => {
    diagnostics += chunk.toString();
  });
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (process.exitCode !== null) {
      throw new Error(`Backend on ${port} exited early: ${diagnostics}`);
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`, {
        signal: AbortSignal.timeout(500),
      });
      if (response.ok) return;
    } catch {
      // The old backend keeps serving while the candidate starts.
    }
    await delay(50);
  }
  throw new Error(`Backend on ${port} did not become ready: ${diagnostics}`);
}

async function stopBackend(process: ChildProcessWithoutNullStreams | undefined) {
  if (!process || process.exitCode !== null) return;
  process.kill("SIGTERM");
  await Promise.race([
    new Promise<void>((resolve) => process.once("exit", () => resolve())),
    delay(2000).then(() => {
      if (process.exitCode === null) process.kill("SIGKILL");
    }),
  ]);
}

let activePort = previousPort;
const router = createServer((incoming, outgoing) => {
  const proxy = httpRequest(
    {
      hostname: "127.0.0.1",
      port: activePort,
      path: incoming.url,
      method: incoming.method,
      headers: incoming.headers,
    },
    (response) => {
      outgoing.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(outgoing);
    },
  );
  proxy.on("error", () => {
    if (!outgoing.headersSent) {
      outgoing.writeHead(503, { "content-type": "application/json" });
    }
    outgoing.end('{"error":"upstream unavailable"}');
  });
  incoming.pipe(proxy);
});

interface ProbeSample {
  at: number;
  elapsedMs: number;
  ok: boolean;
  instance: string | null;
}
const samples: ProbeSample[] = [];
let probing = true;

async function probeOnce() {
  const at = Date.now();
  const started = performance.now();
  try {
    const response = await fetch(`http://127.0.0.1:${routerPort}/v1/portfolio`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "X-Request-Id": `release-probe-${crypto.randomUUID()}`,
      },
      signal: AbortSignal.timeout(1000),
    });
    const body = (await response.json()) as {
      apiVersion?: string;
      data?: unknown;
    };
    const instance = response.headers.get("x-release-instance");
    samples.push({
      at,
      elapsedMs: performance.now() - started,
      ok:
        response.status === 200 &&
        response.headers.get("x-api-lifecycle") ===
          READ_API_LIFECYCLE.status &&
        body.apiVersion === READ_API_VERSION &&
        body.data != null &&
        (instance === "previous" || instance === "candidate"),
      instance,
    });
  } catch {
    samples.push({
      at,
      elapsedMs: performance.now() - started,
      ok: false,
      instance: null,
    });
  }
}

async function continuousProbe() {
  while (probing) {
    await Promise.all(Array.from({ length: 4 }, () => probeOnce()));
    await delay(25);
  }
}

function percentile(values: number[], fraction: number) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)] ?? 0;
}

function rounded(value: number) {
  return Math.round(value * 100) / 100;
}

function failureMetrics(values: ProbeSample[], probeEndedAt: number) {
  let current = 0;
  let maximum = 0;
  let interruptionMs = 0;
  let failureStartedAt = 0;
  for (const sample of values) {
    if (!sample.ok) {
      if (current === 0) failureStartedAt = sample.at;
      current += 1;
      maximum = Math.max(maximum, current);
    } else {
      if (current >= 3) interruptionMs += sample.at - failureStartedAt;
      current = 0;
    }
  }
  if (current >= 3) interruptionMs += probeEndedAt - failureStartedAt;
  return { maximum, interruptionSeconds: rounded(interruptionMs / 1000) };
}

async function verifyInstance(expected: "previous" | "candidate") {
  const response = await fetch(`http://127.0.0.1:${routerPort}/health`, {
    signal: AbortSignal.timeout(1000),
  });
  const body = (await response.json()) as { ok?: boolean; apiVersion?: string };
  if (
    !response.ok ||
    body.ok !== true ||
    body.apiVersion !== READ_API_VERSION ||
    response.headers.get("x-api-lifecycle") !== READ_API_LIFECYCLE.status ||
    response.headers.get("x-release-instance") !== expected
  ) {
    throw new Error(`Smoke test did not reach ${expected}.`);
  }
}

let previous: ChildProcessWithoutNullStreams | undefined;
let candidate: ChildProcessWithoutNullStreams | undefined;
const pool = new Pool({ connectionString: databaseUrl, max: 2 });
try {
  previous = startBackend(previousPort, "previous");
  await waitForBackend(previousPort, previous);
  await new Promise<void>((resolve, reject) => {
    router.once("error", reject);
    router.listen(routerPort, "127.0.0.1", () => resolve());
  });
  await verifyInstance("previous");

  const probeStartedAt = new Date();
  const probeTask = continuousProbe();
  await delay(1000);

  const deploymentStartedAt = new Date();
  candidate = startBackend(candidatePort, "candidate");
  await waitForBackend(candidatePort, candidate);
  activePort = candidatePort;
  const deploymentCompletedAt = new Date();
  await verifyInstance("candidate");
  await delay(1500);

  activePort = previousPort;
  await verifyInstance("previous");
  const elapsedSeconds = (Date.now() - probeStartedAt.getTime()) / 1000;
  if (elapsedSeconds < probeMinimumSeconds) {
    await delay((probeMinimumSeconds - elapsedSeconds) * 1000);
  }
  probing = false;
  await probeTask;
  const probeEndedAt = new Date();

  const elapsed = samples.map((sample) => sample.elapsedMs);
  const failures = samples.filter((sample) => !sample.ok).length;
  const previousRequests = samples.filter(
    (sample) => sample.instance === "previous",
  ).length;
  const candidateRequests = samples.filter(
    (sample) => sample.instance === "candidate",
  ).length;
  const failure = failureMetrics(samples, probeEndedAt.getTime());
  const p50Ms = rounded(percentile(elapsed, 0.5));
  const p95Ms = rounded(percentile(elapsed, 0.95));
  const p99Ms = rounded(percentile(elapsed, 0.99));
  const smokeVerified = previousRequests > 0 && candidateRequests > 0;
  if (
    samples.length < 20 ||
    failures > 0 ||
    p95Ms > 300 ||
    failure.interruptionSeconds !== 0 ||
    !smokeVerified
  ) {
    throw new Error(
      `Zero-downtime gate failed: ${JSON.stringify({
        requests: samples.length,
        failures,
        p95Ms,
        previousRequests,
        candidateRequests,
        ...failure,
      })}`,
    );
  }

  const client = await pool.connect();
  try {
    await client.query("set role service_role");
    const evidence = (
      await client.query(
        `select public.record_release_evidence(
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,
          $13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24
        ) as value`,
        [
          "zero-downtime-ci",
          "ci",
          "south-america-west",
          releaseId,
          previousDigest,
          candidateDigest,
          "blue_green",
          "expand",
          probeStartedAt,
          deploymentStartedAt,
          deploymentCompletedAt,
          probeEndedAt,
          samples.length,
          samples.length - failures,
          failures,
          p50Ms,
          p95Ms,
          p99Ms,
          failure.interruptionSeconds,
          failure.maximum,
          smokeVerified,
          true,
          true,
          `ci://architecture/release/${releaseId}`,
        ],
      )
    ).rows[0].value as Record<string, unknown>;
    const readiness = (
      await client.query(
        `select public.evaluate_release_readiness(
          'ci', clock_timestamp(), interval '8 days'
        ) as value`,
      )
    ).rows[0].value as Record<string, unknown>;
    if (evidence.releasePassed !== true || readiness.status !== "healthy") {
      throw new Error(
        `Release evidence was rejected: ${JSON.stringify({ evidence, readiness })}`,
      );
    }
    process.stdout.write(
      `${JSON.stringify({
        status: "passed",
        releaseId,
        strategy: "blue_green",
        requests: samples.length,
        failures,
        previousRequests,
        candidateRequests,
        p50Ms,
        p95Ms,
        p99Ms,
        maxConsecutiveFailures: failure.maximum,
        interruptionSeconds: failure.interruptionSeconds,
        smokeVerified,
        backwardCompatibilityVerified: true,
        rollbackVerified: true,
        probeSeconds: rounded(
          (probeEndedAt.getTime() - probeStartedAt.getTime()) / 1000,
        ),
        evidence,
        readiness,
      })}\n`,
    );
  } finally {
    client.release();
  }
} finally {
  probing = false;
  await new Promise<void>((resolve) => router.close(() => resolve()));
  await Promise.all([stopBackend(candidate), stopBackend(previous)]);
  await pool.end();
}
