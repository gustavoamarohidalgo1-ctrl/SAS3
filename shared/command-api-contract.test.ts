import { describe, expect, it } from "vitest";
import {
  COMMAND_API_LIFECYCLE,
  CommandApiInputError,
  commandApiLifecycleHeaders,
  parseCommandApiRequest,
} from "./command-api-contract";

const clientId = "10000000-0000-4000-8000-000000000100";
const invoiceId = "10000000-0000-4000-8000-000000000200";
const key = "mobile-command-001";

describe("command API v1 contract", () => {
  it("publica el mismo ciclo de vida mínimo verificable", () => {
    expect(commandApiLifecycleHeaders()).toEqual({
      "X-API-Version": COMMAND_API_LIFECYCLE.contractRevision,
      "X-API-Major-Version": "1",
      "X-API-Lifecycle": "active",
    });
  });

  it("traduce una factura al RPC autoritativo", () => {
    expect(
      parseCommandApiRequest(
        new URL("https://api.test/command-api-v1/invoices"),
        key,
        {
          clientId,
          number: " F-001 ",
          issuedAt: "2026-07-27",
          dueAt: "2026-08-27",
          currency: "PEN",
          amount: 1250.5,
        },
      ),
    ).toEqual({
      resource: "invoices",
      rpc: "create_invoice",
      args: {
        client_id: clientId,
        number: "F-001",
        issued_at: "2026-07-27",
        due_at: "2026-08-27",
        currency: "PEN",
        amount: 1250.5,
        idempotency_key: key,
      },
    });
  });

  it.each([
    {
      path: "bulk-payments",
      body: {
        payments: [{ invoiceId, amount: 100, currency: "PEN" }],
        method: "transfer",
      },
      rpc: "register_bulk_payment",
    },
    {
      path: "payments",
      body: {
        invoiceId,
        amount: 100,
        currency: "PEN",
        method: "transfer",
        reference: "OPER-1",
      },
      rpc: "register_payment",
    },
    {
      path: "payment-promises",
      body: {
        invoiceId,
        promisedFor: "2026-08-10",
        promisedAmount: 100,
        currency: "PEN",
        note: "Confirmado",
      },
      rpc: "register_payment_promise",
    },
    {
      path: "credit-evaluations",
      body: { clientId, requestedAmount: 500, currency: "PEN" },
      rpc: "record_credit_evaluation",
    },
  ])("mapea $path sin reglas financieras locales", ({ path, body, rpc }) => {
    expect(
      parseCommandApiRequest(
        new URL(`https://api.test/command-api-v1/${path}`),
        key,
        body,
      ).rpc,
    ).toBe(rpc);
  });

  it.each([
    [
      "clave idempotente ausente",
      "invoices",
      null,
      { clientId },
    ],
    [
      "selector de organización",
      "credit-evaluations",
      key,
      { clientId, requestedAmount: 1, currency: "PEN", organizationId: "x" },
    ],
    [
      "fecha imposible",
      "payment-promises",
      key,
      {
        invoiceId,
        promisedFor: "2026-02-31",
        promisedAmount: 1,
        currency: "PEN",
      },
    ],
    [
      "UUID inválido",
      "payments",
      key,
      { invoiceId: "other", amount: 1, currency: "PEN", method: "cash" },
    ],
  ])("rechaza %s", (_name, path, idempotency, body) => {
    expect(() =>
      parseCommandApiRequest(
        new URL(`https://api.test/command-api-v1/${path}`),
        idempotency,
        body,
      ),
    ).toThrow(CommandApiInputError);
  });

  it("rechaza query parameters para evitar selectores laterales", () => {
    expect(() =>
      parseCommandApiRequest(
        new URL(
          "https://api.test/command-api-v1/credit-evaluations?tenant=x",
        ),
        key,
        { clientId, requestedAmount: 1, currency: "PEN" },
      ),
    ).toThrow("query parameters");
  });

  it("rechaza facturas repetidas en un lote", () => {
    expect(() => parseCommandApiRequest(
      new URL("https://api.test/command-api-v1/bulk-payments"),
      key,
      {
        payments: [
          { invoiceId, amount: 10, currency: "PEN" },
          { invoiceId, amount: 10, currency: "PEN" },
        ],
        method: "cash",
      },
    )).toThrow("duplicadas");
  });
});
