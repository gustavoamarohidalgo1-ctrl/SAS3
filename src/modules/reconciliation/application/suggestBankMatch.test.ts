import { describe, expect, it } from "vitest";
import type { BankMovement, Invoice } from "../../../domain/models";
import { suggestBankMatch } from "./suggestBankMatch";

const invoice: Invoice = {
  id: "invoice-1",
  clientId: "client-1",
  number: "F001-100",
  issuedAt: "2026-07-01",
  dueAt: "2026-08-01",
  amount: 1250,
  outstandingAmount: 1250,
  currency: "PEN",
  status: "pending",
};

const movement: BankMovement = {
  id: "movement-1",
  providerKey: "bank-open-finance-v1",
  externalId: "external-1",
  occurredAt: "2026-07-27T15:00:00Z",
  amount: 1250,
  currency: "PEN",
  direction: "credit",
  reference: "Pago F001-100",
  status: "pending",
  createdAt: "2026-07-27T15:01:00Z",
};

describe("sugerencias bancarias explicables", () => {
  it("prioriza referencia y monto exacto", () => {
    expect(suggestBankMatch(movement, [invoice])).toEqual({
      invoiceId: invoice.id,
      confidence: 100,
      reason: "reference_and_exact_amount",
    });
  });

  it("sugiere un pago parcial referenciado sin consumir excedentes", () => {
    expect(
      suggestBankMatch({ ...movement, amount: 500 }, [invoice]),
    ).toEqual({
      invoiceId: invoice.id,
      confidence: 94,
      reason: "reference_and_partial_amount",
    });
    expect(
      suggestBankMatch({ ...movement, amount: 1300 }, [invoice]),
    ).toBeUndefined();
  });

  it("solo usa monto cuando la coincidencia es única", () => {
    expect(
      suggestBankMatch(
        { ...movement, reference: "Transferencia cliente" },
        [invoice],
      ),
    ).toMatchObject({ confidence: 82, reason: "unique_exact_amount" });
    expect(
      suggestBankMatch(
        { ...movement, reference: "" },
        [invoice, { ...invoice, id: "invoice-2", number: "F001-200" }],
      ),
    ).toBeUndefined();
  });

  it("ignora débitos, estados terminales y monedas distintas", () => {
    expect(
      suggestBankMatch({ ...movement, direction: "debit" }, [invoice]),
    ).toBeUndefined();
    expect(
      suggestBankMatch({ ...movement, status: "ignored" }, [invoice]),
    ).toBeUndefined();
    expect(
      suggestBankMatch(
        movement,
        [{ ...invoice, currency: "USD" }],
      ),
    ).toBeUndefined();
  });
});
