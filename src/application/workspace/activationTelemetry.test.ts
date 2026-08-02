import { describe, expect, it, vi } from "vitest";
import {
  emitActivation,
  withCommandActivationTelemetry,
} from "./activationTelemetry";

describe("telemetría de activación del piloto", () => {
  it("emite solo capacidad, evento enumerado y UUID de operación", () => {
    const target = new EventTarget();
    const listener = vi.fn();
    target.addEventListener("cobraclaro:activation", listener);

    emitActivation(
      "payment.registered",
      "12345678-1234-4123-8123-123456789abc",
      target,
    );

    expect(listener).toHaveBeenCalledTimes(1);
    const event = listener.mock.calls[0]?.[0] as CustomEvent;
    expect(event.detail).toEqual({
      capability: "portfolio",
      event: "payment.registered",
      operationId: "12345678-1234-4123-8123-123456789abc",
    });
  });

  it("es un no-op sin navegador y nunca lanza", () => {
    expect(() => emitActivation("client.created", "operation-1")).not.toThrow();
  });

  it("emite tras completar el comando correlacionado con su commandId", async () => {
    const target = new EventTarget();
    const listener = vi.fn();
    target.addEventListener("cobraclaro:activation", listener);
    vi.stubGlobal("window", target);
    const gateway = withCommandActivationTelemetry({
      registerPayment: vi.fn().mockResolvedValue(undefined),
      registerPromise: vi.fn().mockResolvedValue(undefined),
      importInvoices: vi.fn().mockResolvedValue(undefined),
      enqueuePortfolioImport: vi.fn().mockResolvedValue({ jobId: "job-1" }),
    });

    await gateway.registerPayment({ commandId: "command-payment" });
    expect(gateway.registerPayment).not.toBe(gateway.registerPromise);
    expect(listener).toHaveBeenCalledTimes(1);
    const first = listener.mock.calls[0]?.[0] as CustomEvent;
    expect(first.detail).toEqual({
      capability: "portfolio",
      event: "payment.registered",
      operationId: "command-payment",
    });

    const queued = await gateway.enqueuePortfolioImport({
      commandId: "command-import",
    });
    expect(queued).toEqual({ jobId: "job-1" });
    expect(listener).toHaveBeenCalledTimes(2);
    const second = listener.mock.calls[1]?.[0] as CustomEvent;
    expect(second.detail.event).toBe("csv_import.completed");
    vi.unstubAllGlobals();
  });

  it("no emite cuando el comando falla y propaga el error", async () => {
    const target = new EventTarget();
    const listener = vi.fn();
    target.addEventListener("cobraclaro:activation", listener);
    vi.stubGlobal("window", target);
    const gateway = withCommandActivationTelemetry({
      registerPayment: vi.fn().mockResolvedValue(undefined),
      registerPromise: vi.fn().mockRejectedValue(new Error("fallo")),
      importInvoices: vi.fn().mockResolvedValue(undefined),
      enqueuePortfolioImport: vi.fn().mockResolvedValue({ jobId: "job-1" }),
    });

    await expect(
      gateway.registerPromise({ commandId: "command-promise" }),
    ).rejects.toThrow("fallo");
    expect(listener).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
