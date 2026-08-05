// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OperationalImprovementConsole } from "../../domain/contracts/OperationalPlatform";
import { OperationalImprovementCenter } from "./OperationalImprovementCenter";

const mocks = vi.hoisted(() => ({
  load: vi.fn(), complete: vi.fn(), backtest: vi.fn(), experiment: vi.fn(),
  access: vi.fn(), integration: vi.fn(), report: vi.fn(), retention: vi.fn(),
  flag: vi.fn(), view: vi.fn(), presence: vi.fn(), fiscal: vi.fn(),
}));

vi.mock("../../application/providers/CobraClaroSlices", () => ({
  useCobraClaroSession: () => ({ runtime: "supabase" }),
  useCobraClaroOperations: () => ({
    loadOperationalImprovementConsole: mocks.load,
    completeOperationalWorkItem: mocks.complete,
    requestCollectionStrategyBacktest: mocks.backtest,
    createCollectionStrategyExperiment: mocks.experiment,
    requestJustInTimeAccess: mocks.access,
    submitIntegrationApproval: mocks.integration,
    scheduleOperationalReport: mocks.report,
    configureRetentionPolicy: mocks.retention,
    configureFeatureFlagLifecycle: mocks.flag,
    saveWorkspaceView: mocks.view,
    renewPresenceLease: mocks.presence,
    configureFiscalCalendar: mocks.fiscal,
  }),
}));

const data: OperationalImprovementConsole = {
  computedAt: "2026-08-03T12:00:00Z",
  workItems: [{ id: "work-1", sourceType: "incident", title: "Proveedor degradado",
    detail: "Tres fallos", priority: "critical", status: "open",
    slaDueAt: "2026-08-03T11:00:00Z", version: 2 }],
  savedViews: [],
  experiments: [{ id: "experiment-1", name: "Contacto temprano", hypothesis: "Mejora recuperación",
    metric: "recovered_amount", allocationPercent: 10, status: "running" }],
  backtests: [{ id: "backtest-1", name: "Histórico 180 días", status: "completed",
    metrics: { eligibleInvoices: 42, historicalRecovered: 1500 }, createdAt: "2026-08-03T10:00:00Z" }],
  devices: [], accessRequests: [], integrations: [], reports: [], retentionPolicies: [],
  featureFlags: [], portalPlans: [{ id: "plan-1", clientId: "client-1", installmentCount: 3,
    totalAmount: 900, currency: "PEN", status: "pending", createdAt: "2026-08-03T10:00:00Z" }],
  validations: [{ id: "validation-1", type: "restore", environment: "staging", status: "passed",
    releaseId: "release-1", evidenceReference: "https://evidence.test/1", completedAt: "2026-08-03T10:00:00Z" }],
  presence: [],
};

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("OperationalImprovementCenter", () => {
  it("carga la autoridad operativa y ejecuta acciones conectadas", async () => {
    for (const mock of Object.values(mocks)) mock.mockResolvedValue(undefined);
    mocks.load.mockResolvedValue(data);
    render(<OperationalImprovementCenter />);
    expect(await screen.findByText("Proveedor degradado")).toBeTruthy();
    expect(screen.getByText(/42 facturas/u)).toBeTruthy();
    expect(screen.getByText("Plan de 3 cuotas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Completar/u }));
    await waitFor(() => expect(mocks.complete).toHaveBeenCalledWith("work-1", expect.any(String), 2));
    fireEvent.click(screen.getByRole("button", { name: "Solicitar backtest" }));
    await waitFor(() => expect(mocks.backtest).toHaveBeenCalledWith(
      "Mora temprana multicanal", expect.objectContaining({ daysOverdue: 15 }),
      expect.any(String), expect.any(String)));
    fireEvent.click(screen.getByRole("button", { name: /Solicitar 30 minutos/u }));
    await waitFor(() => expect(mocks.access).toHaveBeenCalledWith(
      "incidents.manage", expect.any(String), 30));
    fireEvent.click(screen.getByRole("button", { name: /Guardar vista prioritaria/u }));
    await waitFor(() => expect(mocks.view).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /Iniciar experimento A\/B/u }));
    await waitFor(() => expect(mocks.experiment).toHaveBeenCalledWith(
      expect.objectContaining({ allocationPercent: 10 })));
    fireEvent.change(screen.getByLabelText("Integración"), { target: { value: "ERP nuevo" } });
    fireEvent.change(screen.getByLabelText("Proveedor"), { target: { value: "erp-v2" } });
    fireEvent.click(screen.getByRole("button", { name: /Solicitar integración/u }));
    await waitFor(() => expect(mocks.integration).toHaveBeenCalledWith(
      "ERP nuevo", "erp-v2", "sandbox", expect.any(Array)));
    fireEvent.click(screen.getByRole("button", { name: "Programar reporte" }));
    await waitFor(() => expect(mocks.report).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Versionar retención" }));
    await waitFor(() => expect(mocks.retention).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Configurar cierre fiscal" }));
    await waitFor(() => expect(mocks.fiscal).toHaveBeenCalledWith("Calendario fiscal principal", 1, 10));
    fireEvent.click(screen.getByRole("button", { name: "Crear flag gobernado" }));
    await waitFor(() => expect(mocks.flag).toHaveBeenCalled());
  });

  it("muestra el error del servidor sin fabricar una bandeja", async () => {
    mocks.load.mockRejectedValue(new Error("Autoridad operativa no disponible"));
    mocks.presence.mockResolvedValue(undefined);
    render(<OperationalImprovementCenter />);
    expect(await screen.findByText("Autoridad operativa no disponible")).toBeTruthy();
    expect(screen.queryByText("Proveedor degradado")).toBeNull();
  });
});
