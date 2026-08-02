import { describe, expect, it, vi } from "vitest";
import {
  recordActivationEvent,
  type ActivationRpcClient,
} from "./record-activation";

const context = { requestId: "req-1", deploymentRegion: "south-america-west" };
const telemetry = { capability: "portfolio", event: "payment.registered" };

function clientWith(
  rpc: ActivationRpcClient["rpc"],
): ActivationRpcClient {
  return { rpc };
}

describe("recordActivationEvent", () => {
  it("agrega el evento en la organización resuelta por la sesión", async () => {
    const userRpc = vi.fn().mockResolvedValue({
      data: "35000000-0000-0000-0000-000000000010",
      error: null,
    });
    const adminRpc = vi.fn().mockResolvedValue({ data: null, error: null });

    await recordActivationEvent(
      clientWith(userRpc),
      () => clientWith(adminRpc),
      telemetry,
      context,
    );

    expect(userRpc).toHaveBeenCalledWith("current_organization_id");
    expect(adminRpc).toHaveBeenCalledWith("record_activation_event", {
      organization_id: "35000000-0000-0000-0000-000000000010",
      event_name: "payment.registered",
      capability: "portfolio",
    });
  });

  it("no propaga un fallo del RPC y lo registra como advertencia", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const userRpc = vi.fn().mockResolvedValue({
      data: "35000000-0000-0000-0000-000000000010",
      error: null,
    });
    const adminRpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "boom" },
    });

    await expect(
      recordActivationEvent(
        clientWith(userRpc),
        () => clientWith(adminRpc),
        telemetry,
        context,
      ),
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("client.activation_persist_failed"),
    );
    warn.mockRestore();
  });

  it("omite la escritura cuando la sesión no resuelve organización", async () => {
    const userRpc = vi.fn().mockResolvedValue({ data: null, error: null });
    const adminRpc = vi.fn();

    await expect(
      recordActivationEvent(
        clientWith(userRpc),
        () => clientWith(adminRpc),
        telemetry,
        context,
      ),
    ).resolves.toBeUndefined();
    expect(adminRpc).not.toHaveBeenCalled();
  });
});
