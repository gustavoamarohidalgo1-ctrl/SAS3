import type {
  ClientPage,
  ClientPortfolioItem,
  ClientRiskSummary,
  InvoicePage,
  PortfolioSummary,
  WeeklyValueReport,
} from "../../domain/contracts/WorkspaceGateway";
import type {
  Client,
  CreditEvaluation,
  Invoice,
  Payment,
  PaymentPromise,
} from "../../domain/models";
import { normalizeAmount, parseCurrency } from "../../domain/money";

type Row = Record<string, unknown>;

function record(value: unknown, message: string): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(message);
  }
  return value as Row;
}

function responseItems(value: unknown, message: string) {
  const response = record(value, message);
  if (!Array.isArray(response.items)) throw new Error(message);
  return { response, items: response.items };
}

function finiteNumber(value: unknown, message: string) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(message);
  return parsed;
}

export function mapClientPayload(
  value: unknown,
  riskOverride?: Client["risk"],
): Client {
  const row = record(value, "El cliente no tiene un formato válido.");
  const currency = parseCurrency(String(row.creditCurrency));
  return {
    id: String(row.id),
    name: String(row.name),
    ruc: row.taxId == null ? "" : String(row.taxId),
    contact:
      row.contactName == null ? "Sin contacto" : String(row.contactName),
    phone: row.phone == null ? "" : String(row.phone),
    creditLimit: normalizeAmount(Number(row.creditLimit), currency),
    creditCurrency: currency,
    salespersonId: row.salespersonId == null
      ? undefined : String(row.salespersonId),
    salesperson: row.salespersonName == null
      ? "Sin asignar" : String(row.salespersonName),
    risk: riskOverride ?? (row.risk as Client["risk"]),
  };
}

export function mapInvoiceRow(value: unknown): Invoice {
  const row = record(value, "La factura no tiene un formato válido.");
  const currency = parseCurrency(String(row.currency));
  return {
    id: String(row.id),
    number: String(row.number),
    clientId: String(row.client_id),
    issuedAt: String(row.issued_at),
    dueAt: String(row.due_at),
    amount: normalizeAmount(Number(row.original_amount), currency),
    outstandingAmount: normalizeAmount(
      Number(row.outstanding_amount),
      currency,
    ),
    currency,
    status: row.status as Invoice["status"],
  };
}

export function mapPaymentRow(value: unknown): Payment {
  const row = record(value, "El pago no tiene un formato válido.");
  const currency = parseCurrency(String(row.currency));
  return {
    id: String(row.id),
    invoiceId: String(row.invoice_id),
    amount: normalizeAmount(Number(row.amount), currency),
    currency,
    paidAt: String(row.paid_at),
    method: row.method as Payment["method"],
    reference: row.reference == null ? undefined : String(row.reference),
  };
}

export function mapPromiseRow(value: unknown): PaymentPromise {
  const row = record(value, "La promesa no tiene un formato válido.");
  const currency = parseCurrency(String(row.currency));
  return {
    id: String(row.id),
    invoiceId: String(row.invoice_id),
    promisedFor: String(row.promised_for),
    promisedAmount: normalizeAmount(Number(row.promised_amount), currency),
    currency,
    note: row.note == null ? undefined : String(row.note),
    status:
      row.kept === true ? "kept" : row.kept === false ? "broken" : "active",
    createdAt: String(row.created_at),
  };
}

export function mapEvaluationRow(value: unknown): CreditEvaluation {
  const row = record(value, "La evaluación no tiene un formato válido.");
  const currency = parseCurrency(String(row.currency));
  return {
    id: String(row.id),
    clientId: String(row.client_id),
    requestedAmount: normalizeAmount(Number(row.requested_amount), currency),
    availableCredit: normalizeAmount(Number(row.available_credit), currency),
    currency,
    decision: row.decision as CreditEvaluation["decision"],
    rationale: String(row.rationale),
    createdAt: String(row.created_at),
  };
}

export function mapInvoicePageResponse(value: unknown): InvoicePage {
  const { response, items } = responseItems(
    value,
    "La página de facturas no tiene un formato válido.",
  );
  const clients = new Map<string, Client>();
  const invoices = items.map((value): Invoice => {
    const row = record(value, "La factura paginada no tiene un formato válido.");
    const client = mapClientPayload(row.client);
    clients.set(client.id, client);
    const currency = parseCurrency(String(row.currency));
    return {
      id: String(row.id),
      number: String(row.number),
      clientId: client.id,
      issuedAt: String(row.issuedAt),
      dueAt: String(row.dueAt),
      amount: normalizeAmount(Number(row.amount), currency),
      outstandingAmount: normalizeAmount(
        Number(row.outstandingAmount),
        currency,
      ),
      currency,
      status: row.status as Invoice["status"],
    };
  });
  const cursor =
    response.nextCursor && typeof response.nextCursor === "object"
      ? (response.nextCursor as Row)
      : null;
  return {
    invoices,
    clients: [...clients.values()],
    totalCount:
      typeof response.totalCount === "number"
        ? response.totalCount
        : undefined,
    hasMore: response.hasMore === true,
    nextCursor: cursor
      ? { dueAt: String(cursor.dueAt), id: String(cursor.id) }
      : undefined,
  };
}

export function mapClientPageResponse(value: unknown): ClientPage {
  const { response, items } = responseItems(
    value,
    "La página de clientes no tiene un formato válido.",
  );
  const mapped = items.map((value): ClientPortfolioItem => {
    const row = record(value, "El cliente paginado no tiene un formato válido.");
    const risk = row.risk as Client["risk"];
    const client = mapClientPayload(row.client, risk);
    return {
      client,
      outstandingAmount: normalizeAmount(
        Number(row.outstandingAmount),
        client.creditCurrency,
      ),
      availableCredit: normalizeAmount(
        Number(row.availableCredit),
        client.creditCurrency,
      ),
      openInvoiceCount: Number(row.openInvoiceCount),
      overdueInvoiceCount: Number(row.overdueInvoiceCount),
      worstDelayDays: Number(row.worstDelayDays),
      risk,
    };
  });
  const cursor =
    response.nextCursor && typeof response.nextCursor === "object"
      ? (response.nextCursor as Row)
      : null;
  return {
    items: mapped,
    hasMore: response.hasMore === true,
    nextCursor: cursor
      ? { nameKey: String(cursor.nameKey), id: String(cursor.id) }
      : undefined,
  };
}

export function mapClientWindow(value: unknown): Client[] {
  return responseItems(
    value,
    "La ventana de clientes no tiene un formato válido.",
  ).items.map((item) => mapClientPayload(item));
}

export function mapPortfolioSummary(value: unknown): PortfolioSummary {
  const row = record(value, "No se pudo calcular el resumen de cartera.");
  const currency = parseCurrency(String(row.currency));
  return {
    currency,
    openInvoiceCount: Number(row.openInvoiceCount),
    portfolio: normalizeAmount(Number(row.portfolio), currency),
    overdueInvoiceCount: Number(row.overdueInvoiceCount),
    overdueAmount: normalizeAmount(Number(row.overdueAmount), currency),
    recovered: normalizeAmount(Number(row.recovered), currency),
    recoveredThisMonth: normalizeAmount(
      Number(row.recoveredThisMonth),
      currency,
    ),
    activePromiseCount: Number(row.activePromiseCount),
    activePromiseAmount: normalizeAmount(
      Number(row.activePromiseAmount),
      currency,
    ),
    averageCollectionDays: Number(row.averageCollectionDays),
    promiseKeptRate: Number(row.promiseKeptRate ?? 0),
    collectionEffectiveness: Number(row.collectionEffectiveness ?? 0),
    baselineCollectionDays: Number(row.baselineCollectionDays ?? 0),
    attributableRecovered: normalizeAmount(
      Number(row.attributableRecovered ?? 0),
      currency,
    ),
    computedAt: String(row.computedAt),
  };
}

export function mapClientRiskSummary(value: unknown): ClientRiskSummary {
  const row = record(value, "No se pudo calcular el resumen de clientes.");
  return {
    totalClients: Number(row.totalClients),
    healthyClients: Number(row.healthyClients),
    watchClients: Number(row.watchClients),
    criticalClients: Number(row.criticalClients),
    computedAt: String(row.computedAt),
  };
}

export function mapWeeklyValueReport(value: unknown): WeeklyValueReport {
  const message = "No se pudo calcular el resultado semanal.";
  const row = record(value, message);
  const currency = parseCurrency(String(row.currency));
  const keptPromises = finiteNumber(row.keptPromises, message);
  const brokenPromises = finiteNumber(row.brokenPromises, message);
  const resolved = keptPromises + brokenPromises;
  const reliability = resolved > 0
    ? finiteNumber(row.promiseReliability, message)
    : undefined;
  if (
    !/^\d{4}-\d{2}-\d{2}$/u.test(String(row.windowStart)) ||
    !/^\d{4}-\d{2}-\d{2}$/u.test(String(row.windowEnd)) ||
    reliability !== undefined && (reliability < 0 || reliability > 100)
  ) {
    throw new Error(message);
  }
  return {
    windowStart: String(row.windowStart),
    windowEnd: String(row.windowEnd),
    recoveredAmount: normalizeAmount(
      finiteNumber(row.recoveredAmount, message),
      currency,
    ),
    paidInvoiceCount: finiteNumber(row.paidInvoiceCount, message),
    keptPromises,
    brokenPromises,
    promiseReliability: reliability,
    completedTasks: finiteNumber(row.completedTasks, message),
  };
}
