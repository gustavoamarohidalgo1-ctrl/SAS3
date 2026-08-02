import type { CobraClaroSnapshot, DomainEvent } from "../../../domain/contracts/CobraClaroRepository";
import { outstanding } from "../../../domain/portfolio";
import type { CurrencyCode, PaymentMethod } from "../../../domain/models";
import {
  assertSameCurrency,
  normalizeAmount,
  subtractAmounts,
} from "../../../domain/money";
import { ApplicationError } from "../../../domain/errors/ApplicationError";
import {
  assertPositiveAmount,
  exceedsOutstandingBalance,
} from "../../../domain/invoice-invariants";

export interface RegisterPaymentCommand {
  commandId: string;
  eventId: string;
  paymentId: string;
  invoiceId: string;
  amount: number;
  currency: CurrencyCode;
  method: PaymentMethod;
  reference?: string;
  occurredAt: string;
}

export function registerPayment(
  snapshot: CobraClaroSnapshot,
  command: RegisterPaymentCommand,
): CobraClaroSnapshot {
  if (snapshot.processedCommands?.includes(command.commandId)) return snapshot;
  const invoice = snapshot.invoices.find((item) => item.id === command.invoiceId);
  if (!invoice) {
    throw new ApplicationError(
      "INVOICE_NOT_FOUND",
      "La factura no existe.",
      404,
    );
  }
  assertSameCurrency(invoice.currency, command.currency);
  const amount = normalizeAmount(command.amount, command.currency);
  assertPositiveAmount(amount);
  const balance = outstanding(invoice);
  if (exceedsOutstandingBalance(invoice, amount)) {
    throw new ApplicationError(
      "PAYMENT_EXCEEDS_BALANCE",
      "El pago supera el saldo pendiente.",
      409,
    );
  }
  const remaining = subtractAmounts(balance, amount, command.currency);
  const event: DomainEvent = {
    id: command.eventId,
    type: "payment.registered.v1",
    aggregateId: invoice.id,
    occurredAt: command.occurredAt,
    payload: {
      paymentId: command.paymentId,
      amount,
      currency: command.currency,
      method: command.method,
    },
  };
  return {
    ...snapshot,
    invoices: snapshot.invoices.map((item) =>
      item.id === invoice.id
        ? {
            ...item,
            outstandingAmount: remaining,
            status: remaining === 0 ? "paid" : item.status,
          }
        : item,
    ),
    payments: [
      {
        id: command.paymentId,
        invoiceId: command.invoiceId,
        amount,
        currency: command.currency,
        paidAt: command.occurredAt,
        method: command.method,
        reference: command.reference,
      },
      ...snapshot.payments,
    ],
    promises: snapshot.promises.map((promise) =>
      promise.invoiceId === invoice.id && remaining === 0
        ? { ...promise, status: "kept" }
        : promise,
    ),
    processedCommands: [...(snapshot.processedCommands ?? []), command.commandId],
    outbox: [...(snapshot.outbox ?? []), event],
  };
}
