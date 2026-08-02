import { describe, expect, it } from "vitest";
import type { Client, Invoice } from "../../../domain/models";
import { loadClientPage } from "./loadClientPage";

const clients: Client[] = [
  {
    id: "client-b",
    name: "Beta",
    ruc: "202",
    contact: "B",
    phone: "",
    creditLimit: 1000,
    creditCurrency: "PEN",
    salesperson: "",
    risk: "healthy",
  },
  {
    id: "client-a",
    name: "Alfa",
    ruc: "201",
    contact: "A",
    phone: "",
    creditLimit: 1000,
    creditCurrency: "PEN",
    salesperson: "",
    risk: "healthy",
  },
];

const invoices: Invoice[] = [
  {
    id: "invoice-a",
    number: "F-1",
    clientId: "client-a",
    issuedAt: "2026-01-01",
    dueAt: "2026-01-15",
    amount: 900,
    outstandingAmount: 900,
    currency: "PEN",
    status: "pending",
  },
];

describe("loadClientPage", () => {
  it("pagina por nombre e id y calcula riesgo con la cartera completa", () => {
    const first = loadClientPage(
      clients,
      invoices,
      { search: "", pageSize: 1 },
      "2026-02-20",
    );
    const second = loadClientPage(
      clients,
      invoices,
      { search: "", pageSize: 1, cursor: first.nextCursor },
      "2026-02-20",
    );

    expect(first.items[0]).toMatchObject({
      client: { id: "client-a" },
      outstandingAmount: 900,
      availableCredit: 100,
      openInvoiceCount: 1,
      overdueInvoiceCount: 1,
      worstDelayDays: 36,
      risk: "critical",
    });
    expect(second.items[0].client.id).toBe("client-b");
    expect(second.hasMore).toBe(false);
  });

  it("busca por nombre o identificador fiscal", () => {
    expect(
      loadClientPage(
        clients,
        invoices,
        { search: "202" },
        "2026-02-20",
      ).items.map((item) => item.client.id),
    ).toEqual(["client-b"]);
  });
});
