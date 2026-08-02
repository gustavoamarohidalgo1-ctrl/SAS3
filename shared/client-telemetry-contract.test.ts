import { describe, expect, it } from "vitest";
import { parseClientTelemetry } from "../supabase/functions/_shared/client-telemetry-contract";

describe("contrato de telemetría del navegador", () => {
  it("acepta únicamente una capacidad y una release públicas", () => {
    expect(
      parseClientTelemetry({
        capability: "portfolio",
        releaseId: "release-2031.4",
      }),
    ).toEqual({
      capability: "portfolio",
      releaseId: "release-2031.4",
    });
  });

  it("acepta Web Vitals acotados sin URL, usuario ni organización", () => {
    expect(
      parseClientTelemetry({
        type: "web-vital",
        releaseId: "release-2031.4",
        name: "INP",
        value: 182.4,
        rating: "good",
        navigationType: "navigate",
        capability: "dashboard",
      }),
    ).toEqual({
      type: "web-vital",
      releaseId: "release-2031.4",
      name: "INP",
      value: 182.4,
      rating: "good",
      navigationType: "navigate",
      capability: "dashboard",
    });
  });

  it("rechaza métricas no soportadas o fuera de rango", () => {
    expect(() =>
      parseClientTelemetry({
        type: "web-vital",
        releaseId: "release-1",
        name: "TTFB",
        value: -1,
        rating: "unknown",
        navigationType: "navigate",
      }),
    ).toThrow(TypeError);
  });

  it("acepta eventos de activación enumerados con referencia UUID", () => {
    expect(
      parseClientTelemetry({
        type: "activation",
        releaseId: "release-2031.4",
        capability: "portfolio",
        event: "payment.registered",
        operationId: "12345678-1234-4123-8123-123456789abc",
      }),
    ).toEqual({
      type: "activation",
      releaseId: "release-2031.4",
      capability: "portfolio",
      event: "payment.registered",
      operationId: "12345678-1234-4123-8123-123456789abc",
    });
  });

  it.each([
    [
      {
        type: "activation",
        releaseId: "release-1",
        capability: "portfolio",
        event: "payment.registered",
        operationId: "12345678-1234-4123-8123-123456789abc",
        amount: 1500,
      },
    ],
    [
      {
        type: "activation",
        releaseId: "release-1",
        capability: "portfolio",
        event: "client.created",
        operationId: "12345678-1234-4123-8123-123456789abc",
        taxId: "20111111111",
      },
    ],
    [
      {
        type: "activation",
        releaseId: "release-1",
        capability: "portfolio",
        event: "invoice.paid",
        operationId: "12345678-1234-4123-8123-123456789abc",
      },
    ],
    [
      {
        type: "activation",
        releaseId: "release-1",
        capability: "portfolio",
        event: "csv_import.completed",
        operationId: "not-a-uuid",
      },
    ],
    [
      {
        type: "activation",
        releaseId: "release-1",
        capability: "portfolio",
        event: "csv_import.completed",
        operationId: "12345678-1234-4123-8123-123456789abc",
        note: "texto libre",
      },
    ],
  ])("rechaza activaciones fuera de la allowlist o con payload libre: %#", (body) => {
    expect(() => parseClientTelemetry(body)).toThrow(TypeError);
  });

  it.each([
    [{ capability: "unknown", releaseId: "release-1" }],
    [{ capability: "portfolio", releaseId: "x" }],
    [
      {
        capability: "portfolio",
        releaseId: "release-1",
        organizationId: "org-private",
      },
    ],
    [
      {
        capability: "portfolio",
        releaseId: "release-1",
        userId: "user-private",
      },
    ],
    [
      {
        capability: "portfolio",
        releaseId: "release-1",
        error: "customer@example.test",
      },
    ],
    [
      {
        capability: "portfolio",
        releaseId: "release-1",
        url: "https://example.test/client/secret",
      },
    ],
  ])("rechaza dimensiones sensibles o no acotadas: %#", (body) => {
    expect(() => parseClientTelemetry(body)).toThrow(TypeError);
  });
});
