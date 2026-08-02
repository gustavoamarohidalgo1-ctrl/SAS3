import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { SupabaseOperationalTelemetryGateway } from "./SupabaseOperationalTelemetryGateway";

describe("SupabaseOperationalTelemetryGateway", () => {
  it("envía solamente capacidad y release usando la sesión Supabase", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: {}, error: null });
    const client = { functions: { invoke } } as unknown as SupabaseClient;
    const gateway = new SupabaseOperationalTelemetryGateway(
      client,
      "release-2031.4",
    );

    await gateway.recordCapabilityError("portfolio");

    expect(invoke).toHaveBeenCalledWith("ingest-client-telemetry", {
      body: { capability: "portfolio", releaseId: "release-2031.4" },
    });
  });

  it("propaga el fallo para que el bridge pueda degradar sin bloquear la UI", async () => {
    const invoke = vi.fn().mockResolvedValue({
      data: null,
      error: new Error("unavailable"),
    });
    const client = { functions: { invoke } } as unknown as SupabaseClient;
    const gateway = new SupabaseOperationalTelemetryGateway(client, "release-1");

    await expect(
      gateway.recordCapabilityError("dashboard"),
    ).rejects.toThrow("unavailable");
  });

  it("envía Web Vitals sin dimensiones personales", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: {}, error: null });
    const client = { functions: { invoke } } as unknown as SupabaseClient;
    const gateway = new SupabaseOperationalTelemetryGateway(
      client,
      "release-2031.4",
    );

    await gateway.recordWebVital({
      name: "LCP",
      value: 1240,
      rating: "good",
      navigationType: "navigate",
      capability: "dashboard",
    });

    expect(invoke).toHaveBeenCalledWith("ingest-client-telemetry", {
      body: {
        type: "web-vital",
        releaseId: "release-2031.4",
        name: "LCP",
        value: 1240,
        rating: "good",
        navigationType: "navigate",
        capability: "dashboard",
      },
    });
  });

  it("envía errores operativos con referencia correlacionable y sin mensaje", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: {}, error: null });
    const client = { functions: { invoke } } as unknown as SupabaseClient;
    const gateway = new SupabaseOperationalTelemetryGateway(client, "release-1");

    await gateway.recordOperationFailure({
      capability: "portfolio",
      code: "PAYMENT_EXCEEDS_BALANCE",
      operationId: "12345678-1234-4123-8123-123456789abc",
      retriable: false,
    });

    expect(invoke).toHaveBeenCalledWith("ingest-client-telemetry", {
      body: {
        type: "operation-error",
        releaseId: "release-1",
        capability: "portfolio",
        code: "PAYMENT_EXCEEDS_BALANCE",
        operationId: "12345678-1234-4123-8123-123456789abc",
        retriable: false,
      },
    });
  });

  it("envía activaciones del embudo sin montos ni identificadores", async () => {
    const invoke = vi.fn().mockResolvedValue({ data: {}, error: null });
    const client = { functions: { invoke } } as unknown as SupabaseClient;
    const gateway = new SupabaseOperationalTelemetryGateway(
      client,
      "release-2031.4",
    );

    await gateway.recordActivationEvent({
      capability: "clients",
      event: "client.created",
      operationId: "12345678-1234-4123-8123-123456789abc",
    });

    expect(invoke).toHaveBeenCalledWith("ingest-client-telemetry", {
      body: {
        type: "activation",
        releaseId: "release-2031.4",
        capability: "clients",
        event: "client.created",
        operationId: "12345678-1234-4123-8123-123456789abc",
      },
    });
  });
});
