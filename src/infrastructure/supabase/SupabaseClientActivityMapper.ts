import type {
  ClientActivityItem,
  ClientActivityKind,
  ClientActivityPage,
} from "../../domain/contracts/WorkspaceGateway";
import { normalizeAmount, parseCurrency } from "../../domain/money";

type Row = Record<string, unknown>;
const activityKinds = new Set<ClientActivityKind>([
  "invoice",
  "payment",
  "promise",
  "message",
  "dispute",
  "task",
  "credit_evaluation",
  "commercial_event",
]);

function record(value: unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("La actividad del cliente no tiene un formato válido.");
  }
  return value as Row;
}

export function mapClientActivityPageResponse(
  value: unknown,
): ClientActivityPage {
  const response = record(value);
  if (!Array.isArray(response.items)) {
    throw new Error("La actividad del cliente no tiene un formato válido.");
  }
  const items = response.items.map((value): ClientActivityItem => {
    const row = record(value);
    const kind = String(row.kind) as ClientActivityKind;
    if (!activityKinds.has(kind)) {
      throw new Error("El tipo de actividad del cliente no es válido.");
    }
    const currency =
      row.currency == null ? undefined : parseCurrency(String(row.currency));
    return {
      id: String(row.id),
      key: String(row.key),
      kind,
      occurredAt: String(row.occurredAt),
      title: String(row.title),
      detail: String(row.detail),
      status: row.status == null ? undefined : String(row.status),
      amount:
        currency === undefined || row.amount == null
          ? undefined
          : normalizeAmount(Number(row.amount), currency),
      currency,
      invoiceId: row.invoiceId == null ? undefined : String(row.invoiceId),
    };
  });
  const cursor =
    response.nextCursor && typeof response.nextCursor === "object"
      ? (response.nextCursor as Row)
      : null;
  return {
    items,
    hasMore: response.hasMore === true,
    nextCursor: cursor
      ? {
          occurredAt: String(cursor.occurredAt),
          key: String(cursor.key),
        }
      : undefined,
  };
}
