import { describe, expect, it } from "vitest";
import type { Client, Invoice } from "../../../domain/models";
import { loadInvoicePage } from "./loadInvoicePage";

const clients: Client[] = [
  {
    id: "client-a",
    name: "Alfa Retail",
    ruc: "20111111111",
    contact: "Ana",
    phone: "",
    creditLimit: 1000,
    creditCurrency: "PEN",
    salesperson: "",
    risk: "healthy",
  },
  {
    id: "client-b",
    name: "Beta Market",
    ruc: "20222222222",
    contact: "Beto",
    phone: "",
    creditLimit: 1000,
    creditCurrency: "PEN",
    salesperson: "",
    risk: "watch",
  },
];

const invoices: Invoice[] = [
  {
    id: "invoice-c",
    number: "F-003",
    clientId: "client-a",
    issuedAt: "2026-01-01",
    dueAt: "2026-03-01",
    amount: 300,
    outstandingAmount: 300,
    currency: "PEN",
    status: "pending",
  },
  {
    id: "invoice-a",
    number: "F-001",
    clientId: "client-a",
    issuedAt: "2026-01-01",
    dueAt: "2026-01-31",
    amount: 100,
    outstandingAmount: 100,
    currency: "PEN",
    status: "pending",
  },
  {
    id: "invoice-b",
    number: "F-002",
    clientId: "client-b",
    issuedAt: "2026-01-01",
    dueAt: "2026-02-01",
    amount: 200,
    outstandingAmount: 0,
    currency: "PEN",
    status: "paid",
  },
];

describe("loadInvoicePage", () => {
  it("pagina por cursor estable sin duplicar registros", () => {
    const first = loadInvoicePage(
      invoices,
      clients,
      { search: "", status: "all", pageSize: 2 },
      "2026-02-15",
    );
    const second = loadInvoicePage(
      invoices,
      clients,
      {
        search: "",
        status: "all",
        pageSize: 2,
        cursor: first.nextCursor,
      },
      "2026-02-15",
    );

    expect(first.invoices.map((invoice) => invoice.id)).toEqual([
      "invoice-a",
      "invoice-b",
    ]);
    expect(first.hasMore).toBe(true);
    expect(second.invoices.map((invoice) => invoice.id)).toEqual(["invoice-c"]);
    expect(second.hasMore).toBe(false);
  });

  it("busca cliente o factura y aplica vencimiento autoritativo", () => {
    expect(
      loadInvoicePage(
        invoices,
        clients,
        { search: "beta", status: "all" },
        "2026-02-15",
      ).invoices.map((invoice) => invoice.id),
    ).toEqual(["invoice-b"]);
    expect(
      loadInvoicePage(
        invoices,
        clients,
        { search: "", status: "overdue" },
        "2026-02-15",
      ).invoices.map((invoice) => invoice.id),
    ).toEqual(["invoice-a"]);
  });
});
