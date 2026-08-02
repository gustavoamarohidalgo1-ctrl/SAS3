import { describe, expect, it } from "vitest";
import { normalizeTaxBatch } from "./normalizeTaxBatch";

const document = {
  externalId: "provider-1",
  clientTaxId: "20511111111",
  number: "F001-1",
  issuedAt: "2026-07-01",
  dueAt: "2026-07-31",
  currency: "PEN",
  amount: 123.45,
};

describe("normalización tributaria", () => {
  it("produce el contrato canónico sin campos específicos del proveedor", () => {
    expect(normalizeTaxBatch({ documents: [document] }, "PEN")).toEqual([
      document,
    ]);
  });

  it("rechaza moneda, precisión y fechas incompatibles", () => {
    expect(() =>
      normalizeTaxBatch(
        { documents: [{ ...document, currency: "USD" }] },
        "PEN",
      ),
    ).toThrow("Monedas incompatibles");
    expect(() =>
      normalizeTaxBatch(
        { documents: [{ ...document, amount: 123.456 }] },
        "PEN",
      ),
    ).toThrow("precisión");
    expect(() =>
      normalizeTaxBatch(
        { documents: [{ ...document, dueAt: "2026-06-30" }] },
        "PEN",
      ),
    ).toThrow("vencimiento");
  });

  it("limita el tamaño antes de materializar un lote externo", () => {
    expect(() =>
      normalizeTaxBatch({ documents: Array(5001).fill(document) }, "PEN"),
    ).toThrow("5,000");
  });

  it("acota los identificadores externos antes de persistirlos", () => {
    expect(() =>
      normalizeTaxBatch(
        {
          documents: [
            {
              ...document,
              externalId: "x".repeat(201),
            },
          ],
        },
        "PEN",
      ),
    ).toThrow("externalId supera 200");
  });
});
