import { describe, expect, it } from "vitest";
import {
  buildSmartActions,
  buildTeamGoals,
  compareRecoveryPeriods,
  detectPortfolioAnomalies,
  predictPaymentDate,
} from "./smartInsights";
import type { Client, Invoice, Payment, TeamMember } from "../../domain/models";

const client = { id: "c1", name: "Norte", salesperson: "Ana", creditLimit: 1000,
  creditCurrency: "PEN", contact: "Luz", phone: "1", ruc: "201", risk: "watch" } as Client;
const invoice = { id: "i1", number: "F1", clientId: "c1", amount: 100,
  currency: "PEN", issuedAt: "2026-01-01", dueAt: "2026-01-10", status: "pending" } as Invoice;

describe("smartInsights", () => {
  it("explica la siguiente acción y detecta referencias repetidas", () => {
    expect(buildSmartActions({ clients: [client], invoices: [invoice], promises: [],
      disputes: [], tasks: [], today: "2026-03-01" })[0].title).toContain("Llamar");
    const payments = ["p1", "p2"].map((id) => ({ id, invoiceId: "i1", amount: 30,
      currency: "PEN", method: "transfer", reference: "REF", paidAt: "2026-02-20" })) as Payment[];
    expect(detectPortfolioAnomalies([client], [invoice], payments)[0].title).toContain("repetida");
  });
  it("compara ventanas consecutivas de treinta días", () => {
    const payments = [
      { id: "p", invoiceId: "i1", amount: 50, currency: "PEN", method: "cash", paidAt: "2026-02-20" },
      { id: "old", invoiceId: "i1", amount: 25, currency: "PEN", method: "cash", paidAt: "2026-01-20" },
    ] as Payment[];
    expect(compareRecoveryPeriods(payments, "2026-03-01")).toEqual({ current: 50, previous: 25, change: 100 });
  });

  it("predice por mediana histórica y calcula metas por responsable", () => {
    const prior = { ...invoice, id: "i0", dueAt: "2026-01-01", status: "paid" } as Invoice;
    const payments = [{ id: "p", invoiceId: "i0", amount: 100, currency: "PEN",
      method: "cash", paidAt: "2026-01-11" }] as Payment[];
    expect(predictPaymentDate(invoice, [invoice, prior], payments)).toEqual({ date: "2026-01-20", evidence: 1 });
    const member = { id: "member-1", name: "Ana", role: "collector", createdAt: "2026-01-01" } as TeamMember;
    const assigned = { ...client, salespersonId: member.id };
    expect(buildTeamGoals([assigned], [invoice], [member])[0]).toMatchObject({ portfolio: 100, target: 35 });
  });

  it("prioriza disputas, promesas y tareas con razones visibles", () => {
    const disputeAction = buildSmartActions({ clients: [client], invoices: [invoice], promises: [],
      disputes: [{ id: "d", invoiceId: invoice.id, reason: "monto", status: "open",
        createdAt: "2026-01-01", category: "amount" }], tasks: [], today: "2026-01-11" });
    expect(disputeAction[0].confidence).toBe(96);
    const promiseAction = buildSmartActions({ clients: [client], invoices: [invoice],
      promises: [{ id: "promise", invoiceId: invoice.id, promisedFor: "2026-01-10",
        promisedAmount: 50, currency: "PEN", status: "broken", createdAt: "2026-01-01" }],
      disputes: [], tasks: [], today: "2026-01-11" });
    expect(promiseAction[0].title).toContain("Renegociar");
    const taskAction = buildSmartActions({ clients: [client], invoices: [{ ...invoice, dueAt: "2026-03-10" }],
      promises: [], disputes: [], tasks: [{ id: "t", invoiceId: invoice.id, title: "Llamar",
        priority: "high", createdAt: "2026-01-01" }], today: "2026-03-01" });
    expect(taskAction[0].title).toContain("seguimiento");
  });
});
