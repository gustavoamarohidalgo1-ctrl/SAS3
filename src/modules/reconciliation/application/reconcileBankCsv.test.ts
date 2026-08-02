import { describe, expect, it } from "vitest";
import type { Invoice } from "../../../domain/models";
import { reconcileBankCsv } from "./reconcileBankCsv";

const invoice: Invoice = {
  id: "i1",
  clientId: "c1",
  number: "F001-100",
  issuedAt: "2026-07-01",
  dueAt: "2026-08-01",
  amount: 1250,
  outstandingAmount: 1250,
  currency: "PEN",
  status: "pending",
};

describe("conciliación bancaria", () => {
  it("prioriza la referencia de factura", () => {
    const result = reconcileBankCsv(
      "fecha,monto,referencia\n2026-07-27,1250,Pago F001-100",
      [invoice],
      "PEN",
    );
    expect(result[0].matchedInvoiceId).toBe("i1");
    expect(result[0].confidence).toBe(100);
  });

  it("deja sin identificar importes sin coincidencia", () => {
    const result = reconcileBankCsv(
      "fecha,monto,referencia\n2026-07-27,999,Operación 88",
      [invoice],
      "PEN",
    );
    expect(result[0].matchedInvoiceId).toBeUndefined();
  });
});
