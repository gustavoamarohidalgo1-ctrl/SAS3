import { describe, expect, it } from "vitest";
import type {
  Client,
  Invoice,
  StagedTaxDocument,
} from "../../../domain/models";
import {
  assessTaxDocument,
  normalizeTaxIdentifier,
} from "./assessTaxDocument";

const client: Client = {
  id: "client-1",
  name: "Cliente Uno",
  ruc: "20-51111111-1",
  contact: "Ana",
  phone: "",
  creditLimit: 5000,
  creditCurrency: "PEN",
  salesperson: "",
  risk: "healthy",
};

const document: StagedTaxDocument = {
  id: "staged-1",
  providerKey: "tax-pe-v1",
  externalId: "provider-1",
  clientTaxId: "20511111111",
  number: "F001-100",
  issuedAt: "2026-07-01",
  dueAt: "2026-07-31",
  amount: 123.45,
  currency: "PEN",
  status: "pending",
  createdAt: "2026-07-27T12:00:00Z",
};

describe("evaluación revisable de documentos tributarios", () => {
  it("normaliza identificadores fiscales sin formato local", () => {
    expect(normalizeTaxIdentifier(" pe-20.511 abc ")).toBe("PE20511ABC");
  });

  it("resuelve un documento listo sin depender del proveedor", () => {
    expect(assessTaxDocument(document, [client], [], "PEN")).toEqual({
      state: "ready",
      clientId: "client-1",
      clientName: "Cliente Uno",
    });
  });

  it("detiene clientes ausentes, moneda incompatible y números duplicados", () => {
    expect(assessTaxDocument(document, [], [], "PEN")).toEqual({
      state: "client_missing",
    });
    expect(assessTaxDocument(document, [client], [], "USD")).toEqual({
      state: "currency_mismatch",
    });
    const duplicate: Invoice = {
      id: "invoice-1",
      number: document.number,
      clientId: client.id,
      issuedAt: document.issuedAt,
      dueAt: document.dueAt,
      amount: document.amount,
      currency: "PEN",
      status: "pending",
    };
    expect(
      assessTaxDocument(document, [client], [duplicate], "PEN"),
    ).toEqual({
      state: "duplicate_number",
      invoiceId: duplicate.id,
    });
  });

  it("conserva estados terminales para una revisión auditable", () => {
    expect(
      assessTaxDocument(
        { ...document, status: "imported", importedInvoiceId: "invoice-1" },
        [client],
        [],
        "PEN",
      ),
    ).toEqual({ state: "already_imported", invoiceId: "invoice-1" });
    expect(
      assessTaxDocument(
        { ...document, status: "rejected", rejectionReason: "No corresponde" },
        [client],
        [],
        "PEN",
      ),
    ).toEqual({ state: "rejected", reason: "No corresponde" });
  });
});
