import { describe, expect, it } from "vitest";
import { parseSloMeasurement } from "../supabase/functions/_shared/slo-contract";

const validMeasurement = {
  source: "synthetic-regional",
  countryCode: "PE",
  deploymentRegion: "south-america-west",
  resource: "portfolio",
  authenticationType: "api_key",
  windowStart: "2026-07-27T10:00:00-05:00",
  windowEnd: "2026-07-27T10:05:00-05:00",
  requestCount: 100,
  successCount: 97,
  rejectedCount: 2,
  serverErrorCount: 1,
  timeoutCount: 0,
  p50Ms: 80,
  p95Ms: 220,
  p99Ms: 410,
  evidenceUrl: "ci://regional-probe/run-123",
};

describe("contrato de ingestión SLO regional", () => {
  it("normaliza una medición agregada al RPC privado", () => {
    expect(parseSloMeasurement(validMeasurement)).toEqual({
      measurement_source: "synthetic-regional",
      measurement_country_code: "PE",
      measurement_deployment_region: "south-america-west",
      requested_resource: "portfolio",
      requested_authentication_type: "api_key",
      requested_window_start: "2026-07-27T15:00:00.000Z",
      requested_window_end: "2026-07-27T15:05:00.000Z",
      requested_request_count: 100,
      requested_success_count: 97,
      requested_rejected_count: 2,
      requested_server_error_count: 1,
      requested_timeout_count: 0,
      requested_p50_ms: 80,
      requested_p95_ms: 220,
      requested_p99_ms: 410,
      requested_evidence_url: "ci://regional-probe/run-123",
    });
  });

  it.each([
    [{ ...validMeasurement, organizationId: "org-sensitive" }],
    [{ ...validMeasurement, contactEmail: "person@example.test" }],
    [{ ...validMeasurement, requestBody: { search: "cliente privado" } }],
    [{ ...validMeasurement, countryCode: "US" }],
    [{ ...validMeasurement, successCount: 98 }],
    [{ ...validMeasurement, p95Ms: 70 }],
    [{ ...validMeasurement, p99Ms: 60_001 }],
    [
      {
        ...validMeasurement,
        windowEnd: "2026-07-27T11:01:00-05:00",
      },
    ],
    [{ ...validMeasurement, evidenceUrl: "http://insecure.test/evidence" }],
  ])("rechaza datos sensibles o métricas inválidas: %#", (measurement) => {
    expect(() => parseSloMeasurement(measurement)).toThrow(TypeError);
  });
});
