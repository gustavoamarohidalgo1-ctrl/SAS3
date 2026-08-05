// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerSelfServicePanel } from "../portal/CustomerSelfServicePanel";
import { CollectionCommandCenter } from "../operations/CollectionCommandCenter";
import { CustomerEngagementHub } from "../portal/CustomerEngagementHub";
import { DecisionIntelligenceLab } from "../analytics/DecisionIntelligenceLab";
import { FinanceControlCenter } from "../operations/FinanceControlCenter";
import { PlatformControlPlane } from "../settings/PlatformControlPlane";
import { ReliabilityControlCenter } from "../settings/ReliabilityControlCenter";
import { TrustGovernanceCenter } from "../settings/TrustGovernanceCenter";

const actions = vi.hoisted(() => ({
  terminateOtherSessions: vi.fn().mockResolvedValue(undefined),
  refreshWorkspace: vi.fn().mockResolvedValue(undefined),
  createPortalLink: vi.fn().mockResolvedValue("token-1"),
  registerPromise: vi.fn().mockResolvedValue(undefined),
  createInvoiceDispute: vi.fn().mockResolvedValue(undefined),
  loadFinancialApprovalQueue: vi.fn().mockResolvedValue([{ id: "approval-1",
    operation: "bulk_payment", amount: 600, currency: "PEN", rationale: "Pago excepcional",
    status: "pending", requestedBy: "Tesorería", expiresAt: "2026-08-04T12:00:00Z",
    createdAt: "2026-08-03T12:00:00Z" }]),
  requestFinancialApproval: vi.fn().mockResolvedValue(undefined),
  decideFinancialApproval: vi.fn().mockResolvedValue(undefined),
  requestPaymentRefund: vi.fn().mockResolvedValue(undefined),
  detectPaymentReconciliationExceptions: vi.fn().mockResolvedValue(2),
}));
const client = {
  id: "client-1", name: "Mercado Norte", ruc: "201", contact: "Ana", phone: "999",
  email: "ana@norte.pe", whatsappOptInAt: "2026-01-01", creditLimit: 1000,
  creditCurrency: "PEN", salespersonId: "member-1", salesperson: "Luis", risk: "watch",
};
const invoice = { id: "invoice-1", number: "F001", clientId: client.id, issuedAt: "2026-06-01",
  dueAt: "2026-07-01", amount: 900, outstandingAmount: 700, currency: "PEN", status: "pending" };
const portfolio = {
  clients: [client], invoices: [invoice], payments: [{ id: "pay-1", invoiceId: invoice.id,
    amount: 200, currency: "PEN", paidAt: "2026-07-10", method: "transfer", reference: "REF" }],
  promises: [{ id: "promise-1", invoiceId: invoice.id, promisedFor: "2026-08-10",
    promisedAmount: 700, currency: "PEN", status: "active", createdAt: "2026-07-20" }],
  outbox: [], createPortalLink: actions.createPortalLink, registerPromise: actions.registerPromise,
};
const operations = {
  collectionTasks: [{ id: "task-1", invoiceId: invoice.id, title: "Llamar", priority: "high", createdAt: "2026-07-01" }],
  invoiceDisputes: [], teamMembers: [{ id: "member-1", name: "Luis", role: "collector", createdAt: "2026-01-01" }],
  administrativeAudit: [], messageEvents: [], refreshWorkspace: actions.refreshWorkspace,
  createInvoiceDispute: actions.createInvoiceDispute,
  loadFinancialApprovalQueue: actions.loadFinancialApprovalQueue,
  requestFinancialApproval: actions.requestFinancialApproval,
  decideFinancialApproval: actions.decideFinancialApproval,
  requestPaymentRefund: actions.requestPaymentRefund,
  detectPaymentReconciliationExceptions: actions.detectPaymentReconciliationExceptions,
};
const session = { today: "2026-08-02", currency: "PEN", runtime: "supabase",
  user: { name: "Ana", role: "owner" }, terminateOtherSessions: actions.terminateOtherSessions };

vi.mock("../../application/providers/CobraClaroSlices", () => ({
  useCobraClaroPortfolio: () => portfolio,
  useCobraClaroOperations: () => operations,
  useCobraClaroSession: () => session,
}));
vi.mock("../../application/providers/CobraClaroCapabilities", () => ({
  useAnalyticsCapability: () => ({ ...portfolio, today: session.today, currency: session.currency }),
}));

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return { get length() { return values.size; }, clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null, key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); }, setItem: (key, value) => { values.set(key, value); } };
}

beforeEach(() => {
  Object.defineProperty(window, "localStorage", { configurable: true, value: memoryStorage() });
  Object.values(actions).forEach((mock) => mock.mockClear());
  vi.stubGlobal("crypto", { randomUUID: vi.fn(() => `id-${Math.random()}`) });
  vi.stubGlobal("confirm", vi.fn(() => true));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("centros avanzados", () => {
  it("distribuye, solicita ajustes, valida lotes y aprende conciliación", async () => {
    const user = userEvent.setup(); render(<FinanceControlCenter />);
    await user.type(screen.getByLabelText("Importe"), "600");
    await user.click(screen.getByRole("button", { name: "Enviar a aprobación" }));
    await waitFor(() => expect(screen.getByText("1 aprobaciones pendientes")).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Aprobar con MFA" }));
    await waitFor(() => expect(actions.decideFinancialApproval).toHaveBeenCalledOnce());
    await user.type(screen.getByLabelText("Justificación financiera"), "Devolución validada");
    await user.click(screen.getByRole("button", { name: "Crear solicitud" }));
    await user.type(screen.getByPlaceholderText("ruc,factura,monto,vencimiento…"),
      "ruc,factura,monto,vencimiento\n201,F2,20,2026-08-20");
    await user.click(screen.getByRole("button", { name: "Guardar vista previa" }));
    expect(screen.getByText(/1 filas · preview/u)).toBeTruthy();
    await user.type(screen.getByPlaceholderText("Ej. RUC + factura"), "RUC + factura");
    await user.click(screen.getByRole("button", { name: "Aprender regla" }));
    expect(screen.getByText("RUC + factura")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Conciliar pasarela ahora" }));
    await waitFor(() => expect(actions.detectPaymentReconciliationExceptions).toHaveBeenCalledOnce());
  });

  it("mueve cuentas, aplica playbooks y conserva comentarios", async () => {
    const user = userEvent.setup(); render(<CollectionCommandCenter />);
    await user.click(screen.getByRole("button", { name: "Mover F001 adelante" }));
    await user.type(screen.getByPlaceholderText("@menciona a alguien y deja contexto…"), "@Luis revisar promesa");
    await user.click(screen.getByRole("button", { name: "Comentar" }));
    expect(screen.getByText("@Luis revisar promesa")).toBeTruthy();
    expect(window.localStorage.getItem("cobraclaro:collection-board")).toContain("dispute");
  });

  it("explica riesgo, mide feedback y simula recuperación", async () => {
    const user = userEvent.setup(); render(<DecisionIntelligenceLab />);
    expect(screen.getByText("Riesgo de incumplimiento")).toBeTruthy();
    await user.click(screen.getAllByRole("button", { name: "Sí" })[0]);
    await user.click(screen.getByLabelText("F001"));
    expect(screen.getByText(/1 cuentas/u)).toBeTruthy();
    expect(window.localStorage.getItem("cobraclaro:insight-feedback")).toContain('"useful":true');
  });

  it("opera la bandeja respetando frecuencia y estados", async () => {
    const user = userEvent.setup(); render(<CustomerEngagementHub />);
    await user.type(screen.getByPlaceholderText("Escribe un mensaje sujeto a aprobación…"), "¿Confirmamos el pago?");
    await user.click(screen.getByRole("button", { name: "Guardar en cola" }));
    expect(screen.getByText("¿Confirmamos el pago?")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Máximo semanal"), { target: { value: "2" } });
    expect(window.localStorage.getItem("cobraclaro:contact-policies")).toContain('"maxWeekly":2');
  });

  it("revoca sesiones y registra evidencia de gobierno", async () => {
    const user = userEvent.setup(); render(<TrustGovernanceCenter />);
    await user.click(screen.getByRole("button", { name: "Cerrar todas las demás sesiones" }));
    await waitFor(() => expect(actions.terminateOtherSessions).toHaveBeenCalledOnce());
    await user.click(screen.getByRole("button", { name: "Guardar evidencia del cambio" }));
    expect(screen.getByText("retention-policy · Ana")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Probar regla de exportación" }));
    expect(screen.getByText("bulk-export")).toBeTruthy();
  });

  it("configura webhooks, flags y sincronización", async () => {
    const user = userEvent.setup(); render(<PlatformControlPlane />);
    await user.type(screen.getByPlaceholderText("https://erp.example/webhooks"), "https://erp.test/hook");
    await user.click(screen.getByRole("button", { name: "Agregar endpoint" }));
    expect(screen.getByText("https://erp.test/hook")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Reproducir" }));
    expect(screen.getByText(/reintento en 30 s/u)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Sincronizar ahora" }));
    await waitFor(() => expect(actions.refreshWorkspace).toHaveBeenCalledOnce());
  });

  it("oculta simulaciones locales en confiabilidad conectada", async () => {
    const user = userEvent.setup(); render(<ReliabilityControlCenter />);
    expect(screen.getByText(/no consulta monitores/u)).toBeTruthy();
    expect(screen.getAllByText("sin verificar")).toHaveLength(7);
    expect(screen.queryByRole("button", { name: "Reproducir idempotente" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Simular conflicto" })).toBeNull();
    await user.clear(screen.getByLabelText("Nombre del reporte"));
    await user.type(screen.getByLabelText("Nombre del reporte"), "Cierre diario");
    await user.clear(screen.getByLabelText("Destinatarios"));
    await user.type(screen.getByLabelText("Destinatarios"), "ops@example.test");
    await user.click(screen.getByRole("button", { name: "Programar cada lunes" }));
    expect(screen.getByText("Cierre diario")).toBeTruthy();
    await user.click(screen.getByRole("button", {
      name: "Crear desde plantilla de cobranza",
    }));
    expect(screen.getByText("Espacio 2")).toBeTruthy();
    await user.click(screen.getByText("criticalClients").closest("label")!
      .querySelector("input")!);
  });

  it("habilita promesas y disputas desde el autoservicio", async () => {
    const user = userEvent.setup(); render(<CustomerSelfServicePanel client={client as never} invoices={[invoice] as never} />);
    await user.click(screen.getByRole("button", { name: "Proponer fecha" }));
    await waitFor(() => expect(actions.registerPromise).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Reportar problema" }));
    await waitFor(() => expect(actions.createInvoiceDispute).toHaveBeenCalledWith(invoice.id,
      "Observación registrada desde el portal", { category: "other" }));
    await user.click(screen.getByRole("button", { name: "Enviar propuesta de cuotas" }));
    await waitFor(() => expect(window.localStorage.getItem("cobraclaro:payment-plans"))
      .toContain('"installments":3'));
  });
});
