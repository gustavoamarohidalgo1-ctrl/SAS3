import { describe, expect, it } from "vitest";
import { normalizeBankBatch } from "./normalizeBankBatch";

const movement = {
  externalId: "bank-001",
  occurredAt: "2026-07-27T15:00:00Z",
  amount: 1250.5,
  currency: "PEN",
  direction: "credit",
  reference: "Pago F001-100",
};

describe("normalización de gateway bancario", () => {
  it("produce el contrato canónico", () => {
    expect(normalizeBankBatch({ movements: [movement] }, "PEN")).toEqual([
      movement,
    ]);
  });

  it("rechaza moneda, dirección, precisión y lotes incompatibles", () => {
    expect(() =>
      normalizeBankBatch(
        { movements: [{ ...movement, currency: "USD" }] },
        "PEN",
      ),
    ).toThrow("Monedas incompatibles");
    expect(() =>
      normalizeBankBatch(
        { movements: [{ ...movement, direction: "incoming" }] },
        "PEN",
      ),
    ).toThrow("direction");
    expect(() =>
      normalizeBankBatch(
        { movements: [{ ...movement, occurredAt: "2026-07-27T15:00:00" }] },
        "PEN",
      ),
    ).toThrow("occurredAt");
    expect(() =>
      normalizeBankBatch(
        { movements: [{ ...movement, amount: 1.001 }] },
        "PEN",
      ),
    ).toThrow("precisión");
    expect(() =>
      normalizeBankBatch(
        { movements: Array(5001).fill(movement) },
        "PEN",
      ),
    ).toThrow("5,000");
  });
});
