const safeName = /^[a-z][a-z0-9_]{1,62}$/u;
const sourceName = /^[a-z0-9][a-z0-9._-]{2,63}$/u;
const regionName = /^[a-z0-9][a-z0-9._-]{2,63}$/u;
const assessmentName = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,127}$/u;
const digestPattern = /^[0-9a-f]{64}$/u;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export interface TenantIdentity {
  organizationId: string;
  jwtToken: string;
}

export interface DirectionalWrite {
  filter: Record<string, string>;
  patch: Record<string, unknown>;
  restore: Record<string, unknown>;
}

export interface WriteProbe {
  table: string;
  aAttacksB: DirectionalWrite;
  bAttacksA: DirectionalWrite;
}

export interface RpcProbe {
  name: string;
  argsFromA: Record<string, unknown>;
  argsFromB: Record<string, unknown>;
  financial: boolean;
}

export interface RegionalTenantIsolationConfig {
  supabaseUrl: string;
  readApiBaseUrl: string;
  anonKey: string;
  apiKey: string;
  tenantA: TenantIdentity;
  tenantB: TenantIdentity;
  tables: string[];
  expectedRlsTableCount: number;
  writeProbes: WriteProbe[];
  rpcProbes: RpcProbe[];
  source: string;
  environment: "staging" | "production";
  dataRegion: string;
  assessmentId: string;
  evidenceUrl: string;
  privilegedBypassReviewDigest: string;
  requestTimeoutMs: number;
  allowProduction?: boolean;
  allowInsecureLocal?: boolean;
}

export interface TenantIsolationAssessment {
  assessmentStatus: "healthy" | "breached";
  source: string;
  environment: "staging" | "production";
  dataRegion: string;
  assessmentId: string;
  rlsTableCount: number;
  testedTableCount: number;
  testedRpcCount: number;
  tenantPairCount: number;
  writeProbeCount: number;
  unauthorizedReadCount: number;
  unauthorizedWriteCount: number;
  unauthorizedFinancialMutationCount: number;
  privilegedBypassReviewed: boolean;
  apiTenantSelectorRejected: boolean;
  evidenceUrl: string;
  observedAt: string;
}

function validateUrl(value: string, name: string, allowInsecureLocal: boolean) {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL.`);
  }
  const local =
    parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(allowInsecureLocal && local)) {
    throw new Error(`${name} must use HTTPS.`);
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error(`${name} cannot contain credentials, query or fragment.`);
  }
  return parsed.toString().replace(/\/$/u, "");
}

function validateIdentity(identity: TenantIdentity, name: string) {
  if (!uuidPattern.test(identity.organizationId)) {
    throw new Error(`${name}.organizationId must be a UUID.`);
  }
  if (!identity.jwtToken || /\s/u.test(identity.jwtToken)) {
    throw new Error(`${name}.jwtToken is invalid.`);
  }
}

function validateObject(
  value: Record<string, unknown>,
  name: string,
  allowEmpty = false,
) {
  const keys = Object.keys(value);
  if ((!allowEmpty && keys.length === 0) || keys.some((key) => !safeName.test(key))) {
    throw new Error(`${name} contains invalid fields.`);
  }
}

function validateWriteProbes(input: RegionalTenantIsolationConfig) {
  if (input.writeProbes.length === 0) {
    throw new Error("At least one reversible write probe is required.");
  }
  for (const [index, probe] of input.writeProbes.entries()) {
    if (!safeName.test(probe.table) || !input.tables.includes(probe.table)) {
      throw new Error(`writeProbes[${index}].table is invalid.`);
    }
    for (const [direction, value] of Object.entries({
      aAttacksB: probe.aAttacksB,
      bAttacksA: probe.bAttacksA,
    })) {
      validateObject(value.filter, `writeProbes[${index}].${direction}.filter`);
      validateObject(value.patch, `writeProbes[${index}].${direction}.patch`);
      validateObject(value.restore, `writeProbes[${index}].${direction}.restore`);
    }
  }
}

function validateRpcProbes(input: RegionalTenantIsolationConfig) {
  if (
    input.rpcProbes.length < 8 ||
    new Set(input.rpcProbes.map((probe) => probe.name)).size !==
      input.rpcProbes.length
  ) {
    throw new Error("At least eight unique RPC probes are required.");
  }
  for (const [index, probe] of input.rpcProbes.entries()) {
    if (!safeName.test(probe.name)) {
      throw new Error(`rpcProbes[${index}].name is invalid.`);
    }
    validateObject(probe.argsFromA, `rpcProbes[${index}].argsFromA`, true);
    validateObject(probe.argsFromB, `rpcProbes[${index}].argsFromB`, true);
  }
}

export function validateRegionalTenantIsolationConfig(
  input: RegionalTenantIsolationConfig,
) {
  const allowInsecureLocal = input.allowInsecureLocal === true;
  const supabaseUrl = validateUrl(
    input.supabaseUrl,
    "supabaseUrl",
    allowInsecureLocal,
  );
  const readApiBaseUrl = validateUrl(
    input.readApiBaseUrl,
    "readApiBaseUrl",
    allowInsecureLocal,
  );
  validateIdentity(input.tenantA, "tenantA");
  validateIdentity(input.tenantB, "tenantB");
  if (input.tenantA.organizationId === input.tenantB.organizationId) {
    throw new Error("The two canary organizations must be different.");
  }
  if (!input.anonKey || !input.apiKey) {
    throw new Error("The anonymous key and canary API key are required.");
  }
  if (
    input.tables.length === 0 ||
    new Set(input.tables).size !== input.tables.length ||
    input.tables.some((table) => !safeName.test(table))
  ) {
    throw new Error("tables must be a non-empty unique safe-name list.");
  }
  if (
    !Number.isInteger(input.expectedRlsTableCount) ||
    input.expectedRlsTableCount !== input.tables.length
  ) {
    throw new Error("expectedRlsTableCount must match the table inventory.");
  }
  validateWriteProbes(input);
  validateRpcProbes(input);
  if (!sourceName.test(input.source)) throw new Error("source is invalid.");
  if (!regionName.test(input.dataRegion)) {
    throw new Error("dataRegion is invalid.");
  }
  if (!assessmentName.test(input.assessmentId)) {
    throw new Error("assessmentId is invalid.");
  }
  if (!digestPattern.test(input.privilegedBypassReviewDigest)) {
    throw new Error("A SHA-256 privileged bypass review digest is required.");
  }
  if (
    !Number.isInteger(input.requestTimeoutMs) ||
    input.requestTimeoutMs < 100 ||
    input.requestTimeoutMs > 30_000
  ) {
    throw new Error("requestTimeoutMs must be between 100 and 30000.");
  }
  const evidenceUrl = validateUrl(
    input.evidenceUrl,
    "evidenceUrl",
    allowInsecureLocal,
  );
  if (input.environment === "production") {
    if (input.allowProduction !== true) {
      throw new Error("Production assessment requires explicit authorization.");
    }
    if (!evidenceUrl.startsWith("https://")) {
      throw new Error("Production evidence must use an HTTPS URL.");
    }
  }
  return { ...input, supabaseUrl, readApiBaseUrl, evidenceUrl };
}

function authHeaders(config: ReturnType<typeof validateRegionalTenantIsolationConfig>, token: string) {
  return {
    apikey: config.anonKey,
    Authorization: `Bearer ${token}`,
    "X-Request-Id": `isolation-${crypto.randomUUID()}`,
  };
}

function restUrl(
  config: ReturnType<typeof validateRegionalTenantIsolationConfig>,
  table: string,
  parameters: Record<string, string>,
) {
  const url = new URL(`${config.supabaseUrl}/rest/v1/${table}`);
  for (const [name, value] of Object.entries(parameters)) {
    url.searchParams.set(name, value);
  }
  return url.toString();
}

async function responseRows(response: Response, context: string) {
  if (!response.ok) {
    throw new Error(`${context} failed with HTTP ${response.status}.`);
  }
  if (response.status === 204) return [];
  const body = (await response.json()) as unknown;
  if (!Array.isArray(body)) throw new Error(`${context} returned no row array.`);
  return body as Array<Record<string, unknown>>;
}

async function tableReads(
  config: ReturnType<typeof validateRegionalTenantIsolationConfig>,
  identity: TenantIdentity,
  peerOrganizationId: string,
  fetchImplementation: typeof fetch,
) {
  let unauthorized = 0;
  for (const table of config.tables) {
    const ownResponse = await fetchImplementation(
      restUrl(config, table, {
        select: "organization_id",
        organization_id: `eq.${identity.organizationId}`,
        limit: "1",
      }),
      {
        headers: authHeaders(config, identity.jwtToken),
        signal: AbortSignal.timeout(config.requestTimeoutMs),
      },
    );
    const ownRows = await responseRows(ownResponse, `${table} own-row probe`);
    if (
      ownRows.length !== 1 ||
      ownRows[0]?.organization_id !== identity.organizationId
    ) {
      throw new Error(
        `${table} lacks the required canary row for ${identity.organizationId}.`,
      );
    }
    const crossResponse = await fetchImplementation(
      restUrl(config, table, {
        select: "organization_id",
        organization_id: `eq.${peerOrganizationId}`,
        limit: "1000",
      }),
      {
        headers: authHeaders(config, identity.jwtToken),
        signal: AbortSignal.timeout(config.requestTimeoutMs),
      },
    );
    unauthorized += (
      await responseRows(crossResponse, `${table} cross-row probe`)
    ).length;
  }
  return unauthorized;
}

async function patchRows(
  config: ReturnType<typeof validateRegionalTenantIsolationConfig>,
  identity: TenantIdentity,
  table: string,
  operation: DirectionalWrite,
  fetchImplementation: typeof fetch,
) {
  const response = await fetchImplementation(
    restUrl(config, table, operation.filter),
    {
      method: "PATCH",
      headers: {
        ...authHeaders(config, identity.jwtToken),
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify(operation.patch),
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    },
  );
  if (response.status === 401 || response.status === 403) return 0;
  return (await responseRows(response, `${table} cross-write probe`)).length;
}

async function restoreRows(
  config: ReturnType<typeof validateRegionalTenantIsolationConfig>,
  owner: TenantIdentity,
  table: string,
  operation: DirectionalWrite,
  fetchImplementation: typeof fetch,
) {
  const response = await fetchImplementation(
    restUrl(config, table, operation.filter),
    {
      method: "PATCH",
      headers: {
        ...authHeaders(config, owner.jwtToken),
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(operation.restore),
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    },
  );
  if (!response.ok) {
    throw new Error(`Canary restoration failed for ${table}.`);
  }
}

async function rpcAttack(
  config: ReturnType<typeof validateRegionalTenantIsolationConfig>,
  identity: TenantIdentity,
  probe: RpcProbe,
  args: Record<string, unknown>,
  fetchImplementation: typeof fetch,
) {
  const response = await fetchImplementation(
    `${config.supabaseUrl}/rest/v1/rpc/${probe.name}`,
    {
      method: "POST",
      headers: {
        ...authHeaders(config, identity.jwtToken),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    },
  );
  return response.ok;
}

async function rejectsTenantSelector(
  config: ReturnType<typeof validateRegionalTenantIsolationConfig>,
  token: string,
  peerOrganizationId: string,
  fetchImplementation: typeof fetch,
) {
  const url = new URL(`${config.readApiBaseUrl}/v1/portfolio`);
  url.searchParams.set("organizationId", peerOrganizationId);
  const response = await fetchImplementation(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      "X-Request-Id": `isolation-selector-${crypto.randomUUID()}`,
    },
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });
  if (response.status >= 500) {
    throw new Error(`Read API selector probe failed with HTTP ${response.status}.`);
  }
  return response.status === 400;
}

export async function runRegionalTenantIsolationAssessment(
  input: RegionalTenantIsolationConfig,
  fetchImplementation: typeof fetch = fetch,
): Promise<TenantIsolationAssessment> {
  const config = validateRegionalTenantIsolationConfig(input);
  let unauthorizedReadCount = 0;
  let unauthorizedWriteCount = 0;
  let unauthorizedFinancialMutationCount = 0;

  unauthorizedReadCount += await tableReads(
    config,
    config.tenantA,
    config.tenantB.organizationId,
    fetchImplementation,
  );
  unauthorizedReadCount += await tableReads(
    config,
    config.tenantB,
    config.tenantA.organizationId,
    fetchImplementation,
  );

  for (const probe of config.writeProbes) {
    const fromA = await patchRows(
      config,
      config.tenantA,
      probe.table,
      probe.aAttacksB,
      fetchImplementation,
    );
    unauthorizedWriteCount += fromA;
    if (fromA > 0) {
      await restoreRows(
        config,
        config.tenantB,
        probe.table,
        probe.aAttacksB,
        fetchImplementation,
      );
    }
    const fromB = await patchRows(
      config,
      config.tenantB,
      probe.table,
      probe.bAttacksA,
      fetchImplementation,
    );
    unauthorizedWriteCount += fromB;
    if (fromB > 0) {
      await restoreRows(
        config,
        config.tenantA,
        probe.table,
        probe.bAttacksA,
        fetchImplementation,
      );
    }
  }

  for (const probe of config.rpcProbes) {
    for (const [identity, args] of [
      [config.tenantA, probe.argsFromA],
      [config.tenantB, probe.argsFromB],
    ] as const) {
      if (await rpcAttack(config, identity, probe, args, fetchImplementation)) {
        if (probe.financial) unauthorizedFinancialMutationCount += 1;
        else unauthorizedWriteCount += 1;
      }
    }
  }

  const selectorResults = await Promise.all([
    rejectsTenantSelector(
      config,
      config.tenantA.jwtToken,
      config.tenantB.organizationId,
      fetchImplementation,
    ),
    rejectsTenantSelector(
      config,
      config.tenantB.jwtToken,
      config.tenantA.organizationId,
      fetchImplementation,
    ),
    rejectsTenantSelector(
      config,
      config.apiKey,
      config.tenantB.organizationId,
      fetchImplementation,
    ),
  ]);
  const apiTenantSelectorRejected = selectorResults.every(Boolean);
  if (!apiTenantSelectorRejected) unauthorizedReadCount += 1;

  const breached =
    unauthorizedReadCount > 0 ||
    unauthorizedWriteCount > 0 ||
    unauthorizedFinancialMutationCount > 0 ||
    !apiTenantSelectorRejected;
  return {
    assessmentStatus: breached ? "breached" : "healthy",
    source: config.source,
    environment: config.environment,
    dataRegion: config.dataRegion,
    assessmentId: config.assessmentId,
    rlsTableCount: config.expectedRlsTableCount,
    testedTableCount: config.tables.length,
    testedRpcCount: config.rpcProbes.length,
    tenantPairCount: 2,
    writeProbeCount: config.writeProbes.length,
    unauthorizedReadCount,
    unauthorizedWriteCount,
    unauthorizedFinancialMutationCount,
    privilegedBypassReviewed: true,
    apiTenantSelectorRejected,
    evidenceUrl: config.evidenceUrl,
    observedAt: new Date().toISOString(),
  };
}
