// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExecutiveSummaryPanel } from "./ExecutiveSummaryPanel";
import { SmartInsightsPanel } from "./SmartInsightsPanel";

const clipboard = vi.hoisted(() => ({ writeText: vi.fn().mockResolvedValue(undefined) }));

vi.mock("../../application/providers/CobraClaroCapabilities", () => ({
  useAnalyticsCapability: () => ({
    currency: "PEN",
    today: "2026-08-02",
    region: { locale: "es-PE" },
    clients: [{
      id: "client-1", name: "Mercado Norte", ruc: "201", contact: "Ana", phone: "999",
      creditLimit: 1000, creditCurrency: "PEN", salespersonId: "member-1",
      salesperson: "Luis", risk: "critical",
    }],
    invoices: [
      { id: "invoice-1", number: "F001", clientId: "client-1", issuedAt: "2026-05-01",
        dueAt: "2026-06-01", amount: 900, outstandingAmount: 700, currency: "PEN", status: "promised" },
      { id: "invoice-old", number: "F000", clientId: "client-1", issuedAt: "2026-02-01",
        dueAt: "2026-03-01", amount: 100, currency: "PEN", status: "paid" },
    ],
    payments: [
      { id: "payment-1", invoiceId: "invoice-old", amount: 100, currency: "PEN",
        paidAt: "2026-03-08", method: "transfer", reference: "REF-1" },
      { id: "payment-2", invoiceId: "invoice-1", amount: 950, currency: "PEN",
        paidAt: "2026-07-20", method: "transfer", reference: "REF-1" },
    ],
    promises: [{ id: "promise-1", invoiceId: "invoice-1", promisedFor: "2026-07-10",
      promisedAmount: 700, currency: "PEN", status: "broken", createdAt: "2026-06-15" }],
    collectionTasks: [],
    invoiceDisputes: [{ id: "dispute-1", invoiceId: "invoice-1", reason: "Monto",
      status: "open", createdAt: "2026-07-01", category: "amount" }],
    teamMembers: [{ id: "member-1", name: "Luis", role: "collector", createdAt: "2026-01-01" }],
  }),
}));

afterEach(() => {
  cleanup();
  clipboard.writeText.mockClear();
  vi.unstubAllGlobals();
});

describe("inteligencia explicable", () => {
  it("resume exposición, segmenta y permite copiar la lectura", async () => {
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: clipboard });
    const user = userEvent.setup();
    render(<ExecutiveSummaryPanel />);
    expect(screen.getByText("Críticos")).toBeTruthy();
    expect(screen.getByText("Alta exposición")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Copiar resumen" }));
    expect(screen.getByText(/facturas concentran/u)).toBeTruthy();
  });

  it("explica acciones, anomalías, predicción, metas y escenarios", () => {
    render(<SmartInsightsPanel />);
    expect(screen.getByText("Resolver disputa antes de cobrar")).toBeTruthy();
    expect(screen.getByText("Pago mayor que la factura")).toBeTruthy();
    expect(screen.getByText("Referencia de pago repetida")).toBeTruthy();
    expect(screen.getByText(/pago probable/u)).toBeTruthy();
    expect(screen.getByText("Luis")).toBeTruthy();
    fireEvent.change(screen.getByRole("slider", { name: "Porcentaje de recuperación" }), {
      target: { value: "80" },
    });
    expect(screen.getByText("si recuperas el 80% de la cartera vencida")).toBeTruthy();
  });
});
