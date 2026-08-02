import { describe, expect, it } from "vitest";
import type { CobraClaroSnapshot } from "../../../domain/contracts/CobraClaroRepository";
import { loadClientActivityPage } from "./loadClientActivityPage";

const snapshot: CobraClaroSnapshot = {
  clients: [],
  invoices: [{
    id: "invoice-1",
    number: "F001-1",
    clientId: "client-1",
    issuedAt: "2026-07-01",
    dueAt: "2026-07-31",
    amount: 100,
    outstandingAmount: 50,
    currency: "PEN",
    status: "pending",
  }],
  payments: [{
    id: "payment-1",
    invoiceId: "invoice-1",
    amount: 50,
    currency: "PEN",
    paidAt: "2026-07-20T12:00:00.000Z",
    method: "transfer",
  }],
  promises: [],
  evaluations: [],
  processedCommands: [],
  outbox: [],
};

describe("actividad local del cliente", () => {
  it("ordena eventos y pagina con cursor estable", () => {
    const first = loadClientActivityPage(snapshot, {
      clientId: "client-1",
      pageSize: 1,
    });
    expect(first.items[0].kind).toBe("payment");
    expect(first.hasMore).toBe(true);

    const second = loadClientActivityPage(snapshot, {
      clientId: "client-1",
      pageSize: 1,
      cursor: first.nextCursor,
    });
    expect(second.items[0].kind).toBe("invoice");
    expect(second.hasMore).toBe(false);
  });

  it("no mezcla actividades de otro cliente", () => {
    expect(
      loadClientActivityPage(snapshot, { clientId: "client-2" }).items,
    ).toEqual([]);
  });
});
