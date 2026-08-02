import { describe, expect, it } from "vitest";
import type { CobraClaroSnapshot } from "../domain/contracts/CobraClaroRepository";
import { registerPayment } from "./payments/application/registerPayment";
import { registerPromise } from "./collections/application/registerPromise";

function generator(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
}

function snapshot(amount: number): CobraClaroSnapshot {
  return {
    clients: [],
    invoices: [{
      id: "invoice-1",
      clientId: "client-1",
      number: "F001-1",
      issuedAt: "2026-07-01",
      dueAt: "2026-07-31",
      amount,
      outstandingAmount: amount,
      currency: "PEN",
      status: "pending",
    }],
    payments: [],
    promises: [],
    evaluations: [],
    processedCommands: [],
    outbox: [],
  };
}

describe("invariantes financieras generativas", () => {
  it("500 secuencias de pagos conservan saldo, moneda e idempotencia", () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const random = generator(seed);
      const original = Math.floor(random() * 900_000 + 100) / 100;
      let state = snapshot(original);
      let expectedBalance = original;
      for (let index = 0; index < 8 && expectedBalance > 0; index += 1) {
        const amount = Math.min(
          expectedBalance,
          Math.floor((random() * expectedBalance + 0.01) * 100) / 100,
        );
        const command = {
          commandId: `command-${seed}-${index}`,
          eventId: `event-${seed}-${index}`,
          paymentId: `payment-${seed}-${index}`,
          invoiceId: "invoice-1",
          amount,
          currency: "PEN" as const,
          method: "transfer" as const,
          occurredAt: "2026-07-30T12:00:00.000Z",
        };
        const next = registerPayment(state, command);
        expect(registerPayment(next, command)).toBe(next);
        expectedBalance = Math.round((expectedBalance - amount) * 100) / 100;
        expect(next.invoices[0].outstandingAmount).toBe(expectedBalance);
        expect(next.invoices[0].outstandingAmount).toBeGreaterThanOrEqual(0);
        expect(next.payments.every((payment) => payment.currency === "PEN"))
          .toBe(true);
        state = next;
      }
      const paid = state.payments.reduce(
        (total, payment) => total + payment.amount,
        0,
      );
      expect(Math.round((paid + expectedBalance) * 100) / 100).toBe(original);
    }
  });

  it("rechaza siempre pagos y promesas superiores al saldo", () => {
    for (let seed = 1; seed <= 250; seed += 1) {
      const random = generator(seed);
      const balance = Math.floor(random() * 100_000 + 1) / 100;
      const state = snapshot(balance);
      const excess = balance + Math.floor(random() * 10_000 + 1) / 100;
      expect(() => registerPayment(state, {
        commandId: `overpay-${seed}`,
        eventId: `event-${seed}`,
        paymentId: `payment-${seed}`,
        invoiceId: "invoice-1",
        amount: excess,
        currency: "PEN",
        method: "transfer",
        occurredAt: "2026-07-30T12:00:00.000Z",
      })).toThrow(/supera el saldo/u);
      expect(() => registerPromise(state, {
        commandId: `promise-${seed}`,
        eventId: `promise-event-${seed}`,
        promiseId: `promise-id-${seed}`,
        invoiceId: "invoice-1",
        promisedFor: "2026-08-15",
        promisedAmount: excess,
        currency: "PEN",
        occurredAt: "2026-07-30T12:00:00.000Z",
      })).toThrow(/supera el saldo/u);
      expect(state.payments).toEqual([]);
      expect(state.promises).toEqual([]);
    }
  });
});
