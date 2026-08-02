import type {
  TaxDocumentPage,
  TaxDocumentPageCursor,
} from "../../domain/contracts/WorkspaceGateway";
import type { StagedTaxDocument } from "../../domain/models";
import { normalizeAmount, parseCurrency } from "../../domain/money";

function object(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(message);
  }
  return value as Record<string, unknown>;
}

function requiredString(row: Record<string, unknown>, key: string) {
  const value = row[key];
  if (typeof value !== "string" || !value) {
    throw new Error("La página tributaria no tiene un formato válido.");
  }
  return value;
}

function mapCursor(value: unknown): TaxDocumentPageCursor | undefined {
  if (value === null || value === undefined) return undefined;
  const cursor = object(value, "El cursor tributario no es válido.");
  return {
    createdAt: requiredString(cursor, "createdAt"),
    id: requiredString(cursor, "id"),
  };
}

function mapDocument(value: unknown): StagedTaxDocument {
  const row = object(value, "El documento tributario no es válido.");
  const currency = parseCurrency(requiredString(row, "currency"));
  const status = requiredString(row, "status");
  if (!["pending", "imported", "rejected"].includes(status)) {
    throw new Error("El estado tributario no es válido.");
  }
  return {
    id: requiredString(row, "id"),
    providerKey: requiredString(row, "providerKey"),
    externalId: requiredString(row, "externalId"),
    clientTaxId: requiredString(row, "clientTaxId"),
    number: requiredString(row, "number"),
    issuedAt: requiredString(row, "issuedAt"),
    dueAt: requiredString(row, "dueAt"),
    amount: normalizeAmount(Number(row.amount), currency),
    currency,
    status: status as StagedTaxDocument["status"],
    importedInvoiceId:
      typeof row.importedInvoiceId === "string" ? row.importedInvoiceId : undefined,
    reviewedAt: typeof row.reviewedAt === "string" ? row.reviewedAt : undefined,
    rejectionReason:
      typeof row.rejectionReason === "string" ? row.rejectionReason : undefined,
    createdAt: requiredString(row, "createdAt"),
  };
}

export function mapTaxDocumentPage(value: unknown): TaxDocumentPage {
  const page = object(value, "La página tributaria no tiene un formato válido.");
  if (!Array.isArray(page.items) || typeof page.hasMore !== "boolean") {
    throw new Error("La página tributaria no tiene un formato válido.");
  }
  const nextCursor = mapCursor(page.nextCursor);
  if (page.hasMore && !nextCursor) {
    throw new Error("La página tributaria no devolvió su cursor.");
  }
  return {
    items: page.items.map(mapDocument),
    hasMore: page.hasMore,
    nextCursor,
  };
}
