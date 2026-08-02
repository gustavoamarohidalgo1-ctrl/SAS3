import { describe, expect, it } from "vitest";
import { importInvoicesCsv } from "./csvImport";
import type { Client } from "../domain/models";

const clients: Client[] = [
  {
    id: "c1",
    name: "Cliente Uno",
    ruc: "20123456789",
    contact: "Ana",
    phone: "+51999111222",
    creditLimit: 10_000,
    creditCurrency: "PEN",
    salesperson: "Luis",
    risk: "healthy",
  },
];

describe("importación CSV", () => {
  it("importa una fila válida", () => {
    const csv =
      "ruc,factura,monto,emision,vencimiento\n20123456789,F001-1,2500,2026-07-01,2026-08-01";
    const parsed = importInvoicesCsv(csv, clients, [], "PEN", () => "fixed");
    expect(parsed.result.imported).toBe(1);
    expect(parsed.invoices[0].outstandingAmount).toBe(2500);
    expect(parsed.invoices[0].id).toBe("inv-import-fixed");
  });

  it("genera identificadores distintos sin depender del reloj", () => {
    const ids = ["first", "second"];
    const csv =
      "ruc,factura,monto,emision,vencimiento\n" +
      "20123456789,F001-10,100,2026-07-01,2026-08-01\n" +
      "20123456789,F001-11,200,2026-07-01,2026-08-01";
    const parsed = importInvoicesCsv(
      csv,
      clients,
      [],
      "PEN",
      () => ids.shift()!,
    );
    expect(parsed.invoices.map((invoice) => invoice.id)).toEqual([
      "inv-import-first",
      "inv-import-second",
    ]);
  });

  it("rechaza un RUC desconocido sin abortar el archivo", () => {
    const csv =
      "ruc,factura,monto,emision,vencimiento\n20999999999,F001-2,100,2026-07-01,2026-08-01";
    const parsed = importInvoicesCsv(csv, clients, [], "PEN");
    expect(parsed.result.imported).toBe(0);
    expect(parsed.result.errors[0]).toContain("no existe cliente");
  });

  it("omite facturas duplicadas", () => {
    const existing = importInvoicesCsv(
      "ruc,factura,monto,emision,vencimiento\n20123456789,F001-1,2500,2026-07-01,2026-08-01",
      clients,
      [],
      "PEN",
    ).invoices;
    const repeated = importInvoicesCsv(
      "ruc,factura,monto,emision,vencimiento\n20123456789,F001-1,2500,2026-07-01,2026-08-01",
      clients,
      existing,
      "PEN",
    );
    expect(repeated.result.skipped).toBe(1);
  });
});
