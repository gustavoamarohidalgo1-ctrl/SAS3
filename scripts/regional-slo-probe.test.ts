import { describe, expect, it, vi } from "vitest";
import {
  runRegionalSloProbe,
  validateRegionalSloProbeConfig,
  type RegionalSloProbeConfig,
  type SloMeasurement,
} from "./regional-slo-probe";
import {
  READ_API_LIFECYCLE,
  READ_API_VERSION,
  readApiLifecycleHeaders,
} from "../shared/read-api-contract";

const baseConfig: RegionalSloProbeConfig = {
  apiBaseUrl: "https://api.example.test",
  ingestUrl: "https://ingest.example.test/functions/v1/ingest-slo-window",
  jwtToken: "jwt-test-token",
  apiKey: "cc_live_test",
  ingestSecret: "ingest-test-secret",
  source: "regional-test-v1",
  countryCode: "PE",
  deploymentRegion: "south-america-west",
  evidenceUrl: "ci://regional-probe/test",
  requestsPerSeries: 2,
  requestTimeoutMs: 1000,
};

function jsonResponse(
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      ...readApiLifecycleHeaders(READ_API_LIFECYCLE),
      ...extraHeaders,
    },
  });
}

describe("regional SLO probe", () => {
  it("collects and ingests all eight required series without exposing tokens", async () => {
    const ingested: SloMeasurement[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === baseConfig.ingestUrl) {
        expect(new Headers(init?.headers).get("x-slo-ingest-secret")).toBe(
          baseConfig.ingestSecret,
        );
        ingested.push(JSON.parse(String(init?.body)) as SloMeasurement);
        return jsonResponse(201, { duplicate: false });
      }
      const authorization = new Headers(init?.headers).get("authorization");
      expect([
        `Bearer ${baseConfig.jwtToken}`,
        `Bearer ${baseConfig.apiKey}`,
      ]).toContain(authorization);
      return jsonResponse(
        200,
        {
          apiVersion: READ_API_VERSION,
          requestId: crypto.randomUUID(),
          data: { ok: true },
        },
        authorization?.includes("cc_live_")
          ? { "X-API-Environment": "production" }
          : {},
      );
    });

    const result = await runRegionalSloProbe(baseConfig, fetchMock);

    expect(result).toMatchObject({
      status: "passed",
      series: 8,
      requests: 16,
      successes: 16,
      rejected: 0,
      serverErrors: 0,
      timeouts: 0,
    });
    expect(ingested).toHaveLength(8);
    expect(
      new Set(
        ingested.map(
          (value) => `${value.resource}/${value.authenticationType}`,
        ),
      ).size,
    ).toBe(8);
    expect(JSON.stringify(ingested)).not.toContain(baseConfig.jwtToken);
    expect(JSON.stringify(ingested)).not.toContain(baseConfig.apiKey);
    expect(JSON.stringify(ingested)).not.toContain(baseConfig.ingestSecret);
  });

  it("classifies rejected and invalid upstream responses", async () => {
    let apiRequest = 0;
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      if (String(input) === baseConfig.ingestUrl) {
        return jsonResponse(200, { duplicate: true });
      }
      apiRequest += 1;
      return apiRequest % 2 === 0
        ? jsonResponse(403, { error: "forbidden" })
        : jsonResponse(200, { unexpected: true });
    });
    const result = await runRegionalSloProbe(
      { ...baseConfig, requestsPerSeries: 2 },
      fetchMock,
    );
    expect(result.rejected).toBe(8);
    expect(result.serverErrors).toBe(8);
    expect(result.successes).toBe(0);
  });

  it("rechaza una API key sandbox como evidencia SLO productiva", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      if (String(input) === baseConfig.ingestUrl) {
        return jsonResponse(200, { duplicate: false });
      }
      const isApiKey = new Headers(init?.headers)
        .get("authorization")
        ?.includes("cc_live_");
      return jsonResponse(
        200,
        {
          apiVersion: READ_API_VERSION,
          requestId: crypto.randomUUID(),
          data: { sandbox: isApiKey },
        },
        isApiKey ? { "X-API-Environment": "sandbox" } : {},
      );
    });

    const result = await runRegionalSloProbe(
      { ...baseConfig, requestsPerSeries: 1 },
      fetchMock,
    );

    expect(result.serverErrors).toBe(4);
    expect(result.successes).toBe(4);
  });

  it("rejects a country/region mismatch and unsafe endpoint", () => {
    expect(() =>
      validateRegionalSloProbeConfig({
        ...baseConfig,
        countryCode: "MX",
        deploymentRegion: "south-america-west",
      }),
    ).toThrow("deploymentRegion");
    expect(() =>
      validateRegionalSloProbeConfig({
        ...baseConfig,
        apiBaseUrl: "http://api.example.test",
      }),
    ).toThrow("HTTPS");
  });
});
