import { describe, expect, it } from "vitest";
import { mapTaxDocumentPage } from "./SupabaseTaxDocumentMapper";

const document = {
  id: "11111111-1111-4111-8111-111111111111",
  providerKey: "tax-pe-v1",
  externalId: "external-1",
  clientTaxId: "20123456789",
  number: "F001-10",
  issuedAt: "2026-07-01",
  dueAt: "2026-07-31",
  amount: "400.50",
  currency: "PEN",
  status: "pending",
  importedInvoiceId: null,
  reviewedAt: null,
  rejectionReason: null,
  createdAt: "2026-07-30T12:00:00.000Z",
};

describe("mapTaxDocumentPage", () => {
  it("normaliza una página y conserva el cursor opaco", () => {
    expect(mapTaxDocumentPage({
      items: [document],
      hasMore: true,
      nextCursor: {
        createdAt: document.createdAt,
        id: document.id,
      },
    })).toEqual({
      items: [{
        ...document,
        amount: 400.5,
        importedInvoiceId: undefined,
        reviewedAt: undefined,
        rejectionReason: undefined,
      }],
      hasMore: true,
      nextCursor: {
        createdAt: document.createdAt,
        id: document.id,
      },
    });
  });

  it("rechaza páginas truncadas sin cursor y estados desconocidos", () => {
    expect(() => mapTaxDocumentPage({
      items: [document],
      hasMore: true,
      nextCursor: null,
    })).toThrow(/cursor/u);
    expect(() => mapTaxDocumentPage({
      items: [{ ...document, status: "unknown" }],
      hasMore: false,
    })).toThrow(/estado/u);
  });
});
