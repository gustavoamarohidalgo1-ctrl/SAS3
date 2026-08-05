import { describe, expect, it, vi } from "vitest";
import { executeWorkspaceAction } from "./executeWorkspaceAction";

vi.mock("../../app/telemetry/operationTelemetry", () => ({
  emitOperationFailure: vi.fn(),
}));

describe("executeWorkspaceAction", () => {
  it("ejecuta el callback de éxito", async () => {
    const onSuccess = vi.fn();
    const setToast = vi.fn();
    await executeWorkspaceAction(
      vi.fn().mockResolvedValue(undefined),
      onSuccess,
      "dashboard",
      setToast,
    );
    expect(onSuccess).toHaveBeenCalledOnce();
    expect(setToast).not.toHaveBeenCalled();
  });

  it("convierte el fallo en un mensaje seguro", async () => {
    const setToast = vi.fn();
    await executeWorkspaceAction(
      vi.fn().mockRejectedValue(new Error("detalle interno")),
      vi.fn(),
      "portfolio",
      setToast,
    );
    expect(setToast).toHaveBeenCalledWith(expect.stringMatching(/Ref\./u));
    expect(setToast.mock.calls[0]?.[0]).not.toContain("detalle interno");
  });
});
