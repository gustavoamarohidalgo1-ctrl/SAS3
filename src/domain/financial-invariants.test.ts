import { describe, expect, it } from "vitest";
import { ledgerBalances, policyAllows, remainingRefundableAmount, settlementBalances } from "./financial-invariants";

function random(seed = 0x5a531) {
  let state = seed;
  return () => ((state = Math.imul(1664525, state) + 1013904223 >>> 0) / 2 ** 32);
}

describe("financial invariants", () => {
  it("preserva partida doble por moneda en 1000 escenarios", () => {
    const next = random();
    for (let index = 0; index < 1000; index += 1) {
      const amount = Math.round((1 + next() * 100_000) * 100) / 100;
      const currency = next() > .5 ? "PEN" : "USD";
      expect(ledgerBalances([{ direction: "debit", amount, currency },
        { direction: "credit", amount, currency }])).toBe(true);
      expect(ledgerBalances([{ direction: "debit", amount, currency },
        { direction: "credit", amount: amount + .01, currency }])).toBe(false);
    }
  });

  it("cuadra liquidaciones y rechaza mutaciones de un centavo", () => {
    const next = random(91);
    for (let index = 0; index < 1000; index += 1) {
      const gross = Math.round((10 + next() * 1000) * 100) / 100;
      const fee = Math.round(next() * Math.min(20, gross) * 100) / 100;
      const tax = Math.round(next() * Math.min(5, gross - fee) * 100) / 100;
      const line = { gross, fee, tax, net: (Math.round(gross * 100) - Math.round(fee * 100) - Math.round(tax * 100)) / 100 };
      expect(settlementBalances(line, [line])).toBe(true);
      expect(settlementBalances({ ...line, net: line.net + .01 }, [line])).toBe(false);
    }
  });

  it("nunca deja devolver más de lo cobrado y aplica límites explicables", () => {
    expect(remainingRefundableAmount(100, [{ amount: 30, status: "refunded" },
      { amount: 20, status: "approved" }, { amount: 99, status: "failed" }])).toBe(50);
    expect(policyAllows({ amount: 500, amountLimit: 400, weekday: 1,
      allowedWeekdays: [1], localMinutes: 600, startsAtMinutes: 480, endsAtMinutes: 1080 })).toBe(false);
  });
});
