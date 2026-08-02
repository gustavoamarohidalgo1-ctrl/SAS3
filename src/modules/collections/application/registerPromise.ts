import type { CobraClaroSnapshot, DomainEvent } from "../../../domain/contracts/CobraClaroRepository";
import type { CurrencyCode } from "../../../domain/models";
import {
  assertSameCurrency,
  normalizeAmount,
} from "../../../domain/money";
import { ApplicationError } from "../../../domain/errors/ApplicationError";
import {
  assertPositiveAmount,
  exceedsOutstandingBalance,
} from "../../../domain/invoice-invariants";

export interface RegisterPromiseCommand {
  commandId: string;
  eventId: string;
  promiseId: string;
  invoiceId: string;
  promisedFor: string;
  promisedAmount: number;
  currency: CurrencyCode;
  note?: string;
  occurredAt: string;
}

export function registerPromise(
  snapshot: CobraClaroSnapshot,
  command: RegisterPromiseCommand,
): CobraClaroSnapshot {
  if (snapshot.processedCommands?.includes(command.commandId)) return snapshot;
  const invoice = snapshot.invoices.find((item) => item.id === command.invoiceId);
  if (!invoice || invoice.status === "paid") {
    throw new ApplicationError(
      "VALIDATION_FAILED",
      "La factura no admite una promesa.",
      409,
    );
  }
  assertSameCurrency(invoice.currency, command.currency);
  const promisedAmount = normalizeAmount(
    command.promisedAmount,
    command.currency,
  );
  assertPositiveAmount(promisedAmount, "Monto prometido inválido.");
  if (exceedsOutstandingBalance(invoice, promisedAmount)) {
    throw new ApplicationError(
      "VALIDATION_FAILED",
      "La promesa supera el saldo pendiente.",
      409,
    );
  }
  const event: DomainEvent = {
    id: command.eventId,
    type: "payment-promise.registered.v1",
    aggregateId: invoice.id,
    occurredAt: command.occurredAt,
    payload: {
      promiseId: command.promiseId,
      promisedFor: command.promisedFor,
      promisedAmount,
      currency: command.currency,
    },
  };
  return {
    ...snapshot,
    invoices: snapshot.invoices.map((item) =>
      item.id === invoice.id
        ? { ...item, status: "promised", promiseDate: command.promisedFor }
        : item,
    ),
    promises: [
      {
        id: command.promiseId,
        invoiceId: invoice.id,
        promisedFor: command.promisedFor,
        promisedAmount,
        currency: command.currency,
        note: command.note,
        status: "active",
        createdAt: command.occurredAt,
      },
      ...snapshot.promises.filter(
        (item) => item.invoiceId !== invoice.id || item.status !== "active",
      ),
    ],
    processedCommands: [...(snapshot.processedCommands ?? []), command.commandId],
    outbox: [...(snapshot.outbox ?? []), event],
  };
}
