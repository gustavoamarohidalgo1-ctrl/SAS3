import { describe, expect, it } from "vitest";
import type { CobraClaroSnapshot } from "../domain/contracts/CobraClaroRepository";
import { registerPromise } from "./collections/application/registerPromise";
import { recordCreditEvaluation } from "./credit/application/recordCreditEvaluation";
import { authorize, can } from "./identity/domain/permissions";
import { createInvoice } from "./invoicing/application/createInvoice";
import { importInvoices } from "./invoicing/application/importInvoices";
import { registerPayment } from "./payments/application/registerPayment";

function snapshot(): CobraClaroSnapshot {
  return {
    invoices: [
      {
        id: "invoice-1",
        number: "F001-1",
        clientId: "client-1",
        issuedAt: "2026-07-01",
        dueAt: "2026-07-31",
        amount: 1_000,
        outstandingAmount: 1_000,
        currency: "PEN",
        status: "pending",
      },
    ],
    payments: [],
    promises: [],
    evaluations: [],
    processedCommands: [],
    outbox: [],
  };
}

describe("casos de uso financieros", () => {
  it("registra un pago una sola vez y emite un evento versionado", () => {
    const command = {
      commandId: "command-1",
      eventId: "event-1",
      paymentId: "payment-1",
      invoiceId: "invoice-1",
      amount: 1_000,
      currency: "PEN" as const,
      method: "transfer" as const,
      occurredAt: "2026-07-27T10:00:00-05:00",
    };
    const paid = registerPayment(snapshot(), command);
    const repeated = registerPayment(paid, command);

    expect(paid.invoices[0]).toMatchObject({
      outstandingAmount: 0,
      status: "paid",
    });
    expect(paid.payments).toHaveLength(1);
    expect(paid.outbox?.[0].type).toBe("payment.registered.v1");
    expect(repeated).toBe(paid);
  });

  it("rechaza un pago mayor al saldo", () => {
    expect(() =>
      registerPayment(snapshot(), {
        commandId: "command-2",
        eventId: "event-2",
        paymentId: "payment-2",
        invoiceId: "invoice-1",
        amount: 1_001,
        currency: "PEN",
        method: "cash",
        occurredAt: "2026-07-27T10:00:00-05:00",
      }),
    ).toThrow("supera el saldo");
  });

  it("crea facturas y rechaza números duplicados", () => {
    const command = {
      commandId: "command-3",
      eventId: "event-3",
      invoiceId: "invoice-2",
      issuedAt: "2026-07-27",
      occurredAt: "2026-07-27T10:00:00-05:00",
      invoice: {
        number: "F001-2",
        clientId: "client-1",
        dueAt: "2026-08-27",
        amount: 500,
        currency: "PEN" as const,
      },
    };
    const created = createInvoice(snapshot(), command);

    expect(created.invoices[0]).toMatchObject({
      number: "F001-2",
      outstandingAmount: 500,
      status: "pending",
    });
    expect(() =>
      createInvoice(created, { ...command, commandId: "command-4" }),
    ).toThrow("ya existe");
  });

  it("registra promesas, evaluaciones e importaciones en el Outbox", () => {
    const promised = registerPromise(snapshot(), {
      commandId: "command-5",
      eventId: "event-5",
      promiseId: "promise-1",
      invoiceId: "invoice-1",
      promisedFor: "2026-08-05",
      promisedAmount: 800,
      currency: "PEN",
      occurredAt: "2026-07-27T10:00:00-05:00",
    });
    const evaluated = recordCreditEvaluation(promised, {
      commandId: "command-6",
      eventId: "event-6",
      evaluationId: "evaluation-1",
      occurredAt: "2026-07-27T10:01:00-05:00",
      evaluation: {
        clientId: "client-1",
        requestedAmount: 3_000,
        availableCredit: 5_000,
        currency: "PEN",
        decision: "approved",
        rationale: "Crédito disponible.",
      },
    });
    const imported = importInvoices(evaluated, {
      commandId: "command-7",
      eventId: "event-7",
      occurredAt: "2026-07-27T10:02:00-05:00",
      invoices: [
        {
          id: "invoice-3",
          number: "F001-3",
          clientId: "client-1",
          issuedAt: "2026-07-27",
          dueAt: "2026-08-27",
          amount: 900,
          outstandingAmount: 900,
          currency: "PEN",
          status: "pending",
        },
      ],
    });

    expect(imported.promises).toHaveLength(1);
    expect(imported.evaluations).toHaveLength(1);
    expect(imported.invoices).toHaveLength(2);
    expect(imported.outbox?.map((event) => event.type)).toEqual([
      "payment-promise.registered.v1",
      "credit-evaluation.recorded.v1",
      "invoices.imported.v1",
    ]);
  });
});

describe("autorización", () => {
  it("aplica permisos explícitos y no acepta sesiones ausentes", () => {
    expect(can("owner", "workspace:reset")).toBe(true);
    expect(can("collector", "bank-movement:review")).toBe(true);
    expect(can("owner", "integration:manage")).toBe(true);
    expect(can("admin", "integration:manage")).toBe(true);
    expect(can("collector", "integration:manage")).toBe(false);
    expect(can("sales", "bank-movement:review")).toBe(false);
    expect(can("sales", "payment:register")).toBe(false);
    expect(() => authorize(null, "credit:evaluate")).toThrow("iniciar sesión");
    expect(() =>
      authorize(
        {
          id: "sales-1",
          name: "Ventas",
          email: "ventas@example.com",
          role: "sales",
          organizationName: "Demo",
        },
        "payment:register",
      ),
    ).toThrow("no tiene el permiso");
  });
});
