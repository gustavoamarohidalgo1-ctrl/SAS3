import { describe, expect, it } from "vitest";
import type {
  BankMovement,
  Client,
  Invoice,
  Payment,
  SalesOrder,
  TeamMember,
} from "../../domain/models";
import {
  buildReconciliationSuggestions,
  buildSalesMetrics,
} from "./commercialAnalysis";

const member: TeamMember = {
  id: "sales-1",
  name: "Ana",
  role: "sales",
  createdAt: "2026-07-01",
};
const client: Client = {
  id: "client-1",
  name: "Cliente",
  ruc: "20500000001",
  contact: "Contacto",
  phone: "+51999999999",
  creditLimit: 2_000,
  creditCurrency: "PEN",
  salespersonId: member.id,
  salesperson: member.name,
  risk: "healthy",
};
const invoice: Invoice = {
  id: "invoice-1",
  clientId: client.id,
  number: "F001-1",
  issuedAt: "2026-07-01",
  dueAt: "2026-07-30",
  amount: 600,
  outstandingAmount: 400,
  currency: "PEN",
  status: "pending",
};
const payment: Payment = {
  id: "payment-1",
  invoiceId: invoice.id,
  amount: 200,
  currency: "PEN",
  paidAt: "2026-07-20",
  method: "transfer",
};
const orders: SalesOrder[] = [
  {
    id: "order-1",
    clientId: client.id,
    salespersonId: member.id,
    number: "PED-1",
    amount: 600,
    currency: "PEN",
    status: "fulfilled",
    invoiceId: invoice.id,
    createdAt: "2026-07-01",
  },
  {
    id: "order-2",
    clientId: client.id,
    salespersonId: member.id,
    number: "PED-2",
    amount: 300,
    currency: "PEN",
    status: "approved",
    createdAt: "2026-07-02",
  },
  {
    id: "order-3",
    clientId: client.id,
    salespersonId: member.id,
    number: "PED-3",
    amount: 100,
    currency: "PEN",
    status: "rejected",
    createdAt: "2026-07-03",
  },
];

describe("commercialAnalysis", () => {
  it("conserva pedidos facturados en el desempeño acumulado", () => {
    const [metric] = buildSalesMetrics({
      clients: [client],
      invoices: [invoice],
      payments: [payment],
      salesOrders: orders,
      teamMembers: [member],
    });

    expect(metric).toMatchObject({
      orders: 3,
      approved: 2,
      amount: 900,
      recovered: 200,
      portfolio: 400,
    });
  });

  it("omite responsables sin actividad ni cartera", () => {
    expect(buildSalesMetrics({
      clients: [],
      invoices: [],
      payments: [],
      salesOrders: [],
      teamMembers: [member],
    })).toEqual([]);
  });

  it("construye sólo sugerencias bancarias revisables y explicables", () => {
    const movement: BankMovement = {
      id: "movement-1",
      providerKey: "bank-v1",
      externalId: "external-1",
      occurredAt: "2026-07-20T10:00:00Z",
      amount: invoice.outstandingAmount ?? invoice.amount,
      currency: "PEN",
      direction: "credit",
      reference: `Pago ${invoice.number}`,
      status: "pending",
      createdAt: "2026-07-20T10:00:00Z",
    };
    const suggestions = buildReconciliationSuggestions(
      [
        movement,
        { ...movement, id: "debit", direction: "debit" },
        { ...movement, id: "reviewed", status: "ignored" },
        { ...movement, id: "unknown", amount: 12, reference: "sin referencia" },
      ],
      [invoice],
    );

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      movement: { id: movement.id },
      invoice: { id: invoice.id },
      suggestion: { confidence: 100 },
    });
  });

  it("usa el importe original si la factura aún no expone saldo", () => {
    const [metric] = buildSalesMetrics({
      clients: [client],
      invoices: [{ ...invoice, outstandingAmount: undefined }],
      payments: [{ ...payment, invoiceId: "another-invoice" }],
      salesOrders: [],
      teamMembers: [member],
    });
    expect(metric.portfolio).toBe(invoice.amount);
    expect(metric.recovered).toBe(0);
  });
});
