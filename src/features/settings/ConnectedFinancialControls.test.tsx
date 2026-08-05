// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FinancialOperationsConsole } from "../../domain/contracts/FinancialControl";
import { ConnectedFinancialControls } from "./ConnectedFinancialControls";

const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("../../application/providers/CobraClaroSlices", () => ({
  useCobraClaroSession: () => ({ runtime: "supabase" }),
  useCobraClaroOperations: () => ({ loadFinancialOperationsConsole: mocks.load }),
}));

const data = { computedAt: "2026-08-03T00:00:00Z", settlements: [], periods: [],
  chargebacks: [], exports: [], evidenceExports: [],
  policies: [{ id: "policy-1", name: "Exportación reforzada", operation: "export",
    role: "admin", currency: "PEN", amountLimit: 500, requireAal2: true, enabled: true }],
  providers: [{ providerKey: "payments", state: "open", consecutiveFailures: 3 }],
  incidents: [{ id: "incident-1", type: "provider_outage", severity: "high", status: "open",
    summary: "Circuit breaker de pagos abierto", detectedAt: "2026-08-03T00:00:00Z" }],
} satisfies FinancialOperationsConsole;

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("ConnectedFinancialControls", () => {
  it("muestra políticas y estado de resiliencia del servidor", async () => {
    mocks.load.mockResolvedValue(data);
    const { rerender } = render(<ConnectedFinancialControls view="security" />);
    expect(await screen.findByText("Exportación reforzada")).toBeTruthy();
    expect(screen.getByText(/MFA AAL2/u)).toBeTruthy();
    rerender(<ConnectedFinancialControls view="reliability" />);
    expect(await screen.findByText("Circuit breaker de pagos abierto")).toBeTruthy();
    expect(screen.getByText("payments")).toBeTruthy();
  });

  it("declara el error conectado en vez de un estado saludable falso", async () => {
    mocks.load.mockRejectedValue(new Error("Monitor no disponible"));
    render(<ConnectedFinancialControls view="reliability" />);
    expect(await screen.findByText("Monitor no disponible")).toBeTruthy();
  });
});
