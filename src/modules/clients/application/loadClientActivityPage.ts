import type { CobraClaroSnapshot } from "../../../domain/contracts/CobraClaroRepository";
import type {
  ClientActivityItem,
  ClientActivityPage,
  ClientActivityPageQuery,
} from "../../../domain/contracts/WorkspaceGateway";

function invoiceNumber(
  snapshot: CobraClaroSnapshot,
  invoiceId: string,
): string {
  return snapshot.invoices.find((invoice) => invoice.id === invoiceId)
    ?.number ?? "Factura";
}

export function loadClientActivityPage(
  snapshot: CobraClaroSnapshot,
  query: ClientActivityPageQuery,
): ClientActivityPage {
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
  const clientInvoiceIds = new Set(
    snapshot.invoices
      .filter((invoice) => invoice.clientId === query.clientId)
      .map((invoice) => invoice.id),
  );
  const activities: ClientActivityItem[] = [
    ...snapshot.invoices
      .filter((invoice) => invoice.clientId === query.clientId)
      .map((invoice): ClientActivityItem => ({
        id: invoice.id,
        key: `invoice:${invoice.id}`,
        kind: "invoice",
        occurredAt: `${invoice.issuedAt}T12:00:00.000Z`,
        title: `Factura ${invoice.number}`,
        detail: `Vence ${invoice.dueAt}`,
        status: invoice.status,
        amount: invoice.amount,
        currency: invoice.currency,
        invoiceId: invoice.id,
      })),
    ...snapshot.payments
      .filter((payment) => clientInvoiceIds.has(payment.invoiceId))
      .map((payment): ClientActivityItem => ({
        id: payment.id,
        key: `payment:${payment.id}`,
        kind: "payment",
        occurredAt: payment.paidAt,
        title: `Pago de ${invoiceNumber(snapshot, payment.invoiceId)}`,
        detail: payment.reference
          ? `${payment.method} · referencia registrada`
          : payment.method,
        status: "registered",
        amount: payment.amount,
        currency: payment.currency,
        invoiceId: payment.invoiceId,
      })),
    ...snapshot.promises
      .filter((promise) => clientInvoiceIds.has(promise.invoiceId))
      .map((promise): ClientActivityItem => ({
        id: promise.id,
        key: `promise:${promise.id}`,
        kind: "promise",
        occurredAt: promise.createdAt,
        title: `Promesa de ${invoiceNumber(snapshot, promise.invoiceId)}`,
        detail: `Compromiso para ${promise.promisedFor}`,
        status: promise.status,
        amount: promise.promisedAmount,
        currency: promise.currency,
        invoiceId: promise.invoiceId,
      })),
    ...snapshot.evaluations
      .filter((evaluation) => evaluation.clientId === query.clientId)
      .map((evaluation): ClientActivityItem => ({
        id: evaluation.id,
        key: `credit_evaluation:${evaluation.id}`,
        kind: "credit_evaluation",
        occurredAt: evaluation.createdAt,
        title: "Evaluación de crédito",
        detail: evaluation.rationale,
        status: evaluation.decision,
        amount: evaluation.requestedAmount,
        currency: evaluation.currency,
      })),
  ];
  const visible = activities
    .filter(
      (item) =>
        !query.cursor ||
        item.occurredAt < query.cursor.occurredAt ||
        (
          item.occurredAt === query.cursor.occurredAt &&
          item.key < query.cursor.key
        ),
    )
    .sort(
      (left, right) =>
        right.occurredAt.localeCompare(left.occurredAt) ||
        right.key.localeCompare(left.key),
    );
  const items = visible.slice(0, pageSize);
  const last = items.at(-1);
  return {
    items,
    hasMore: visible.length > pageSize,
    nextCursor:
      visible.length > pageSize && last
        ? { occurredAt: last.occurredAt, key: last.key }
        : undefined,
  };
}
