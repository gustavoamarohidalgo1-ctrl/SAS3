// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FinancialOperationsConsole as ConsoleData } from "../../domain/contracts/FinancialControl";
import { FinancialOperationsConsole } from "./FinancialOperationsConsole";

const mocks = vi.hoisted(() => ({
  load: vi.fn(), close: vi.fn(), reconcile: vi.fn(), exportJob: vi.fn(), evidence: vi.fn(),
}));
vi.mock("../../application/providers/CobraClaroSlices", () => ({
  useCobraClaroSession: () => ({ runtime: "supabase" }),
  useCobraClaroOperations: () => ({ loadFinancialOperationsConsole: mocks.load,
    closeAccountingPeriod: mocks.close, reconcilePaymentSettlement: mocks.reconcile,
    requestFinancialExport: mocks.exportJob, requestFinancialEvidenceExport: mocks.evidence }),
}));

const data: ConsoleData = {
  computedAt: "2026-08-03T12:00:00Z",
  settlements: [{ id: "settlement-1", providerKey: "payments", reference: "SET-1",
    currency: "PEN", grossAmount: 100, feeAmount: 3, taxAmount: 1, netAmount: 96,
    status: "imported", settledAt: "2026-08-03T00:00:00Z" }],
  periods: [{ id: "period-open", startsOn: "2026-08-01", endsOn: "2026-08-31", status: "open" },
    { id: "period-closed", startsOn: "2026-07-01", endsOn: "2026-07-31", status: "closed",
      ledgerRootHash: "a".repeat(64) }],
  chargebacks: [{ id: "case-1", providerCaseId: "CASE-1", amount: 20, currency: "PEN",
    status: "evidence_due", evidenceDueAt: "2026-08-10T00:00:00Z", evidenceCount: 2 }],
  incidents: [{ id: "incident-1", type: "provider_outage", severity: "high", status: "open",
    summary: "Pasarela temporalmente degradada", detectedAt: "2026-08-03T00:00:00Z" }],
  providers: [{ providerKey: "payments", state: "open", consecutiveFailures: 3,
    retryAfter: "2026-08-03T13:00:00Z" }],
  exports: [{ id: "export-1", erpKey: "download", status: "completed", sha256: "b".repeat(64),
    createdAt: "2026-08-03T00:00:00Z" }],
  evidenceExports: [{ id: "evidence-1", periodId: "period-closed", status: "completed",
    signatureReference: "kms-signature-1", createdAt: "2026-08-03T00:00:00Z" }],
  policies: [],
};

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("FinancialOperationsConsole", () => {
  it("carga datos autoritativos y ejecuta cada acción financiera", async () => {
    mocks.load.mockResolvedValue(data); mocks.close.mockResolvedValue(undefined);
    mocks.reconcile.mockResolvedValue(undefined); mocks.exportJob.mockResolvedValue("export-2");
    mocks.evidence.mockResolvedValue("evidence-2");
    render(<FinancialOperationsConsole />);
    expect(await screen.findByText("SET-1")).toBeTruthy();
    expect(screen.getByText(/firma kms-signature-1/u)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Conciliar" }));
    await waitFor(() => expect(mocks.reconcile).toHaveBeenCalledWith("settlement-1"));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(mocks.close).toHaveBeenCalledWith("period-open", expect.any(String)));
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    await waitFor(() => expect(mocks.exportJob).toHaveBeenCalledWith("period-closed", "download"));
    fireEvent.click(screen.getByRole("button", { name: /Evidencia firmada/u }));
    await waitFor(() => expect(mocks.evidence).toHaveBeenCalledWith("period-closed"));
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    await waitFor(() => expect(mocks.load.mock.calls.length).toBeGreaterThan(4));
  });

  it("expone un fallo de carga sin fabricar datos", async () => {
    mocks.load.mockRejectedValue(new Error("Proveedor financiero no disponible"));
    render(<FinancialOperationsConsole />);
    expect(await screen.findByText("Proveedor financiero no disponible")).toBeTruthy();
  });
});
