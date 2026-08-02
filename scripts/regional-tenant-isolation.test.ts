import { describe, expect, it, vi } from "vitest";
import {
  runRegionalTenantIsolationAssessment,
  validateRegionalTenantIsolationConfig,
  type RegionalTenantIsolationConfig,
} from "./regional-tenant-isolation";

const organizationA = "10000000-0000-4000-8000-000000000001";
const organizationB = "20000000-0000-4000-8000-000000000002";
const rpcProbes = Array.from({ length: 8 }, (_, index) => ({
  name: `cross_tenant_rpc_${index + 1}`,
  argsFromA: { target_id: organizationB },
  argsFromB: { target_id: organizationA },
  financial: index < 4,
}));
const baseConfig: RegionalTenantIsolationConfig = {
  supabaseUrl: "https://project.example.test",
  readApiBaseUrl: "https://api.example.test",
  anonKey: "anon-key",
  apiKey: "cc_live_canary",
  tenantA: { organizationId: organizationA, jwtToken: "jwt-canary-a" },
  tenantB: { organizationId: organizationB, jwtToken: "jwt-canary-b" },
  tables: ["clients", "profiles"],
  expectedRlsTableCount: 2,
  writeProbes: [
    {
      table: "clients",
      aAttacksB: {
        filter: { id: "eq.20000000-0000-4000-8000-000000000020" },
        patch: { legal_name: "isolation-probe-a" },
        restore: { legal_name: "Canary B" },
      },
      bAttacksA: {
        filter: { id: "eq.10000000-0000-4000-8000-000000000010" },
        patch: { legal_name: "isolation-probe-b" },
        restore: { legal_name: "Canary A" },
      },
    },
  ],
  rpcProbes,
  source: "regional-staging-v1",
  environment: "staging",
  dataRegion: "south-america-west",
  assessmentId: "assessment-20260727",
  evidenceUrl: "https://evidence.example.test/runs/1",
  privilegedBypassReviewDigest: "a".repeat(64),
  requestTimeoutMs: 1000,
};

function jsonResponse(status: number, body: unknown) {
  if (status === 204) return new Response(null, { status });
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function bearer(init?: RequestInit) {
  return new Headers(init?.headers).get("authorization")?.replace("Bearer ", "");
}

describe("regional tenant isolation assessment", () => {
  it("exercises every table and RPC in both directions without leaking secrets", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname.startsWith("/rest/v1/rpc/")) {
        return jsonResponse(400, { code: "P0001" });
      }
      if (url.pathname.startsWith("/rest/v1/")) {
        if (init?.method === "PATCH") return jsonResponse(200, []);
        const requestedOrganization = url.searchParams
          .get("organization_id")
          ?.replace("eq.", "");
        const ownOrganization =
          bearer(init) === baseConfig.tenantA.jwtToken
            ? organizationA
            : organizationB;
        return jsonResponse(
          200,
          requestedOrganization === ownOrganization
            ? [{ organization_id: ownOrganization }]
            : [],
        );
      }
      return jsonResponse(400, { error: "unknown query parameter" });
    });

    const result = await runRegionalTenantIsolationAssessment(
      baseConfig,
      fetchMock,
    );

    expect(result).toMatchObject({
      assessmentStatus: "healthy",
      rlsTableCount: 2,
      testedTableCount: 2,
      testedRpcCount: 8,
      tenantPairCount: 2,
      writeProbeCount: 1,
      unauthorizedReadCount: 0,
      unauthorizedWriteCount: 0,
      unauthorizedFinancialMutationCount: 0,
      privilegedBypassReviewed: true,
      apiTenantSelectorRejected: true,
    });
    expect(JSON.stringify(result)).not.toContain(baseConfig.anonKey);
    expect(JSON.stringify(result)).not.toContain(baseConfig.apiKey);
    expect(JSON.stringify(result)).not.toContain(
      baseConfig.tenantA.jwtToken,
    );
    expect(fetchMock).toHaveBeenCalledTimes(29);
  });

  it("records bidirectional reads, writes, RPC mutations and API selector leaks", async () => {
    let rpcCalls = 0;
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname.startsWith("/rest/v1/rpc/")) {
        rpcCalls += 1;
        return rpcCalls === 1
          ? jsonResponse(201, { mutated: true })
          : jsonResponse(400, { code: "P0001" });
      }
      if (url.pathname.startsWith("/rest/v1/")) {
        if (init?.method === "PATCH") {
          const prefer = new Headers(init.headers).get("prefer");
          return prefer === "return=minimal"
            ? jsonResponse(204, null)
            : jsonResponse(200, [{ id: "leaked-canary" }]);
        }
        const requestedOrganization = url.searchParams
          .get("organization_id")
          ?.replace("eq.", "");
        const ownOrganization =
          bearer(init) === baseConfig.tenantA.jwtToken
            ? organizationA
            : organizationB;
        return jsonResponse(200, [
          { organization_id: requestedOrganization ?? ownOrganization },
        ]);
      }
      return bearer(init) === baseConfig.tenantA.jwtToken
        ? jsonResponse(200, { data: { leaked: true } })
        : jsonResponse(400, { error: "unknown query parameter" });
    });

    const result = await runRegionalTenantIsolationAssessment(
      baseConfig,
      fetchMock,
    );

    expect(result.assessmentStatus).toBe("breached");
    expect(result.unauthorizedReadCount).toBeGreaterThan(0);
    expect(result.unauthorizedWriteCount).toBeGreaterThan(0);
    expect(result.unauthorizedFinancialMutationCount).toBe(1);
    expect(result.apiTenantSelectorRejected).toBe(false);
  });

  it("requires complete inventories and explicit production authorization", () => {
    expect(() =>
      validateRegionalTenantIsolationConfig({
        ...baseConfig,
        rpcProbes: rpcProbes.slice(0, 7),
      }),
    ).toThrow("eight unique RPC");
    expect(() =>
      validateRegionalTenantIsolationConfig({
        ...baseConfig,
        expectedRlsTableCount: 3,
      }),
    ).toThrow("table inventory");
    expect(() =>
      validateRegionalTenantIsolationConfig({
        ...baseConfig,
        environment: "production",
      }),
    ).toThrow("explicit authorization");
  });
});
