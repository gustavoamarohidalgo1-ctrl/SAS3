import { describe, expect, it } from "vitest";
import { evaluateCredit, outstanding, riskForClient } from "./portfolio";
import type { Client, Invoice } from "./models";

const client: Client = {
  id: "c1",
  name: "Cliente prueba",
  ruc: "20123456789",
  contact: "Ana",
  phone: "+51999111222",
  creditLimit: 10_000,
  creditCurrency: "PEN",
  salesperson: "Luis",
  risk: "healthy",
};

function invoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: "i1",
    number: "F001-1",
    clientId: client.id,
    issuedAt: "2026-06-01",
    dueAt: "2026-08-01",
    amount: 3_000,
    outstandingAmount: 3_000,
    currency: "PEN",
    status: "pending",
    ...overrides,
  };
}

describe("reglas de cartera", () => {
  it("usa el saldo pendiente y no el monto original", () => {
    expect(outstanding(invoice({ amount: 5_000, outstandingAmount: 1_250 }))).toBe(
      1_250,
    );
  });

  it("rechaza un pedido que supera el crédito disponible", () => {
    const result = evaluateCredit(client, [invoice()], 8_000, "2026-07-27");
    expect(result.decision).toBe("rejected");
    expect(result.availableCredit).toBe(7_000);
  });

  it("marca como crítica una cuenta con más de 30 días", () => {
    expect(
      riskForClient(
        client,
        [invoice({ dueAt: "2026-05-01", outstandingAmount: 500 })],
        "2026-07-27",
      ),
    ).toBe("critical");
  });
});
