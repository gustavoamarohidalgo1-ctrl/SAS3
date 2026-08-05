import { describe, expect, it } from "vitest";
import type { Client, Invoice, Payment, TeamMember } from "./models";
import {
  allocatePayment, assignPortfolio, clientRiskProbability, forecastCash,
  previewImport, recommendContact, simulateRecovery, webhookBackoff,
} from "./advanced-operations";

const client = { id: "c1", name: "Norte", ruc: "201", contact: "Ana", phone: "1",
  creditLimit: 1000, creditCurrency: "PEN", salesperson: "", risk: "watch",
  email: "a@norte.pe", whatsappOptInAt: "2026-01-01" } as Client;
const invoices = [
  { id: "i1", number: "F1", clientId: "c1", issuedAt: "2026-01-01", dueAt: "2026-01-10",
    amount: 600, outstandingAmount: 500, currency: "PEN", status: "pending" },
  { id: "i2", number: "F2", clientId: "c1", issuedAt: "2026-02-01", dueAt: "2026-03-10",
    amount: 400, currency: "PEN", status: "pending" },
] as Invoice[];

describe("advancedOperations", () => {
  it("distribuye pagos por vencimiento sin exceder saldos", () => {
    expect(allocatePayment(invoices, 700)).toEqual([
      { invoiceId: "i1", invoiceNumber: "F1", amount: 500, remaining: 0 },
      { invoiceId: "i2", invoiceNumber: "F2", amount: 200, remaining: 200 },
    ]);
  });
  it("valida una importación antes de aplicarla", () => {
    expect(previewImport("ruc,factura,monto,vencimiento\n201,F1,10,2026-01-01")).toMatchObject({ rows: 1, valid: 1 });
    expect(previewImport("ruc,monto\n201,x").errors).toContain("Falta factura");
  });
  it("pronostica, explica riesgo y recomienda contacto", () => {
    const payments = [{ id: "p", invoiceId: "i1", amount: 50, currency: "PEN",
      paidAt: "2026-02-01", method: "cash" }] as Payment[];
    expect(forecastCash(invoices, payments, "2026-02-01").base).toBeGreaterThan(0);
    expect(clientRiskProbability(client, invoices, "2026-02-01").score).toBeGreaterThan(10);
    expect(recommendContact(client).channel).toBe("WhatsApp");
  });
  it("simula recuperación, balancea asignaciones y limita reintentos", () => {
    const members = [{ id: "m1", name: "Luis", role: "collector", createdAt: "2026-01-01" }] as TeamMember[];
    expect(simulateRecovery(invoices, ["i1"]).expected).toBe(340);
    expect(assignPortfolio([client], members)[0].member.id).toBe("m1");
    expect(webhookBackoff(20)).toBe(3600);
  });
});
