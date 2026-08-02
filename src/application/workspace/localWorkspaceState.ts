import { initialClients, initialInvoices } from "./demoSeed";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import {
  defaultRegionalSettings,
  todayInTimeZone,
} from "../../domain/region";
import type { Payment } from "../../domain/models";

export const localRegion = defaultRegionalSettings;

const seedPayments: Payment[] = [
  {
    id: "pay-001",
    invoiceId: "inv-007",
    amount: 3150,
    currency: "PEN",
    paidAt: "2026-07-05T15:20:00-05:00",
    method: "transfer",
    reference: "BCP-842103",
  },
];

export const initialLocalSnapshot: CobraClaroSnapshot = {
  clients: initialClients,
  invoices: initialInvoices.map((invoice) => ({
    ...invoice,
    outstandingAmount:
      ["paid", "cancelled"].includes(invoice.status) ? 0 : invoice.amount,
  })),
  payments: seedPayments,
  promises: initialInvoices
    .filter((invoice) => invoice.promiseDate)
    .map((invoice) => ({
      id: `promise-${invoice.id}`,
      invoiceId: invoice.id,
      promisedFor: invoice.promiseDate!,
      promisedAmount: invoice.amount,
      currency: invoice.currency,
      status: "active" as const,
      createdAt: "2026-07-25T09:00:00-05:00",
    })),
  evaluations: [],
  processedCommands: [],
  outbox: [],
};

export function normalizeLocalSnapshot(
  state: CobraClaroSnapshot,
  today: string,
): CobraClaroSnapshot {
  return {
    ...state,
    clients: state.clients ?? initialClients,
    processedCommands: state.processedCommands ?? [],
    outbox: state.outbox ?? [],
    promises: state.promises.map((promise) => {
      const invoice = state.invoices.find(
        (item) => item.id === promise.invoiceId,
      );
      const currency = promise.currency ?? invoice?.currency ?? "PEN";
      if (
        promise.status === "active" &&
        promise.promisedFor < today &&
        invoice?.status !== "paid" &&
        invoice?.status !== "cancelled"
      ) {
        return { ...promise, currency, status: "broken" };
      }
      return { ...promise, currency };
    }),
    invoices: state.invoices.map((invoice) => ({
      ...invoice,
      currency: invoice.currency ?? "PEN",
      outstandingAmount:
        invoice.outstandingAmount ??
        (["paid", "cancelled"].includes(invoice.status) ? 0 : invoice.amount),
    })),
    payments: state.payments.map((payment) => ({
      ...payment,
      currency: payment.currency ?? "PEN",
    })),
    evaluations: state.evaluations.map((evaluation) => ({
      ...evaluation,
      currency: evaluation.currency ?? "PEN",
    })),
  };
}

export function loadLocalSnapshot(
  repository: CobraClaroRepository,
  today = todayInTimeZone(localRegion.timezone),
) {
  try {
    return normalizeLocalSnapshot(
      repository.load() ?? initialLocalSnapshot,
      today,
    );
  } catch (cause) {
    if (
      cause instanceof Error &&
      cause.name === "UnsupportedLocalSnapshotVersionError"
    ) {
      console.warn(
        `[cobraclaro] ${cause.message} Se inicia con la semilla y se ` +
          "conserva el dato guardado sin sobrescribirlo.",
      );
    }
    return initialLocalSnapshot;
  }
}

export { initialClients };
