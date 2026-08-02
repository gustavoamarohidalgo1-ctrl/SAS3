import { describe, expect, it } from "vitest";
import type { Invoice } from "./models";
import { ApplicationError } from "./errors/ApplicationError";
import {
  assertPositiveAmount,
  exceedsOutstandingBalance,
  POSITIVE_AMOUNT_MESSAGE,
} from "./invoice-invariants";

function invoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "invoice-1",
    number: "F001-1",
    clientId: "client-1",
    issuedAt: "2026-07-01",
    dueAt: "2026-07-31",
    amount: 1_000,
    currency: "PEN",
    status: "pending",
    ...overrides,
  };
}

describe("assertPositiveAmount", () => {
  it("acepta montos mayores que cero", () => {
    expect(() => assertPositiveAmount(0.01)).not.toThrow();
    expect(() => assertPositiveAmount(1_000)).not.toThrow();
  });

  it("rechaza cero y montos negativos con INVALID_AMOUNT", () => {
    for (const amount of [0, -0.01, -1_000]) {
      try {
        assertPositiveAmount(amount);
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(ApplicationError);
        expect((error as ApplicationError).code).toBe("INVALID_AMOUNT");
        expect((error as ApplicationError).httpStatus).toBe(422);
        expect((error as ApplicationError).safeMessage).toBe(
          POSITIVE_AMOUNT_MESSAGE,
        );
      }
    }
  });

  it("permite personalizar el mensaje seguro", () => {
    expect(() =>
      assertPositiveAmount(0, "Monto prometido inválido."),
    ).toThrow("Monto prometido inválido.");
  });
});

describe("exceedsOutstandingBalance", () => {
  it("usa el monto total cuando no hay saldo parcial registrado", () => {
    const target = invoice({ amount: 500 });
    expect(exceedsOutstandingBalance(target, 500)).toBe(false);
    expect(exceedsOutstandingBalance(target, 500.01)).toBe(true);
  });

  it("compara contra el saldo pendiente normalizado", () => {
    const target = invoice({ amount: 1_000, outstandingAmount: 250 });
    expect(exceedsOutstandingBalance(target, 250)).toBe(false);
    expect(exceedsOutstandingBalance(target, 249.99)).toBe(false);
    expect(exceedsOutstandingBalance(target, 250.01)).toBe(true);
  });

  it("normaliza el monto según los decimales de la moneda", () => {
    const target = invoice({ amount: 100, currency: "CLP" });
    expect(exceedsOutstandingBalance(target, 100.4)).toBe(false);
    expect(exceedsOutstandingBalance(target, 100.6)).toBe(true);
  });
});
