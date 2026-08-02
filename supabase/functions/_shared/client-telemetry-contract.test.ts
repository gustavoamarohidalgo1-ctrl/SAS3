import { describe, expect, it } from "vitest";
import { parseClientTelemetry } from "./client-telemetry-contract";

describe("client telemetry contract", () => {
  it("acepta fallos operativos sin mensajes ni datos personales", () => {
    expect(parseClientTelemetry({
      type: "operation-error",
      releaseId: "release-2026",
      capability: "commercial",
      code: "PROVIDER_UNAVAILABLE",
      operationId: "12345678-1234-4123-8123-123456789abc",
      retriable: true,
    })).toMatchObject({
      type: "operation-error",
      code: "PROVIDER_UNAVAILABLE",
    });
  });

  it("acepta eventos de activación del embudo sin montos ni identificadores fiscales", () => {
    expect(parseClientTelemetry({
      type: "activation",
      releaseId: "release-2026",
      capability: "clients",
      event: "client.created",
      operationId: "12345678-1234-4123-8123-123456789abc",
    })).toMatchObject({
      type: "activation",
      event: "client.created",
    });
  });

  it("rechaza eventos de activación fuera de la allowlist o con texto libre", () => {
    expect(() => parseClientTelemetry({
      type: "activation",
      releaseId: "release-2026",
      capability: "portfolio",
      event: "custom.freeform",
      operationId: "12345678-1234-4123-8123-123456789abc",
    })).toThrow(TypeError);
    expect(() => parseClientTelemetry({
      type: "activation",
      releaseId: "release-2026",
      capability: "portfolio",
      event: "csv_import.completed",
      operationId: "12345678-1234-4123-8123-123456789abc",
      detail: "cartera julio",
    })).toThrow(/no está permitido/u);
  });

  it("rechaza campos libres que puedan filtrar información sensible", () => {
    expect(() => parseClientTelemetry({
      type: "operation-error",
      releaseId: "release-2026",
      capability: "portfolio",
      code: "OPERATION_FAILED",
      operationId: "12345678-1234-4123-8123-123456789abc",
      retriable: false,
      errorMessage: "dato sensible",
    })).toThrow(/no está permitido/u);
  });
});
