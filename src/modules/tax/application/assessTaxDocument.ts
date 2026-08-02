import type {
  Client,
  CurrencyCode,
  Invoice,
  StagedTaxDocument,
} from "../../../domain/models";

export type TaxDocumentAssessment =
  | { state: "ready"; clientId: string; clientName: string }
  | { state: "already_imported"; invoiceId?: string }
  | { state: "rejected"; reason?: string }
  | { state: "client_missing" }
  | { state: "duplicate_number"; invoiceId: string }
  | { state: "currency_mismatch" };

export function normalizeTaxIdentifier(value: string): string {
  return value.toUpperCase().replace(/[^0-9A-Z]/g, "");
}

export function assessTaxDocument(
  document: StagedTaxDocument,
  clients: Client[],
  invoices: Invoice[],
  organizationCurrency: CurrencyCode,
): TaxDocumentAssessment {
  if (document.status === "imported") {
    return {
      state: "already_imported",
      invoiceId: document.importedInvoiceId,
    };
  }
  if (document.status === "rejected") {
    return { state: "rejected", reason: document.rejectionReason };
  }
  if (document.currency !== organizationCurrency) {
    return { state: "currency_mismatch" };
  }

  const duplicate = invoices.find(
    (invoice) => invoice.number === document.number,
  );
  if (duplicate) {
    return { state: "duplicate_number", invoiceId: duplicate.id };
  }

  const normalizedTaxId = normalizeTaxIdentifier(document.clientTaxId);
  const client = clients.find(
    (item) => normalizeTaxIdentifier(item.ruc) === normalizedTaxId,
  );
  if (!client) return { state: "client_missing" };

  return {
    state: "ready",
    clientId: client.id,
    clientName: client.name,
  };
}
