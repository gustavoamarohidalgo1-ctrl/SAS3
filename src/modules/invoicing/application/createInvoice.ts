import type { CobraClaroSnapshot, DomainEvent } from "../../../domain/contracts/CobraClaroRepository";
import type { Invoice } from "../../../domain/models";
import { normalizeAmount } from "../../../domain/money";
import { ApplicationError } from "../../../domain/errors/ApplicationError";
import { assertPositiveAmount } from "../../../domain/invoice-invariants";

export interface CreateInvoiceCommand {
  commandId: string;
  eventId: string;
  invoiceId: string;
  issuedAt: string;
  occurredAt: string;
  invoice: Omit<Invoice, "id" | "status" | "issuedAt" | "outstandingAmount">;
}

export function createInvoice(
  snapshot: CobraClaroSnapshot,
  command: CreateInvoiceCommand,
): CobraClaroSnapshot {
  if (snapshot.processedCommands?.includes(command.commandId)) return snapshot;
  if (snapshot.invoices.some((item) => item.number === command.invoice.number)) {
    throw new ApplicationError(
      "DUPLICATE_INVOICE",
      "La factura ya existe.",
      409,
    );
  }
  const amount = normalizeAmount(
    command.invoice.amount,
    command.invoice.currency,
  );
  assertPositiveAmount(amount);
  const created: Invoice = {
    ...command.invoice,
    amount,
    id: command.invoiceId,
    issuedAt: command.issuedAt,
    outstandingAmount: amount,
    status: "pending",
  };
  const event: DomainEvent = {
    id: command.eventId,
    type: "invoice.created.v1",
    aggregateId: created.id,
    occurredAt: command.occurredAt,
    payload: {
      number: created.number,
      amount: created.amount,
      currency: created.currency,
    },
  };
  return {
    ...snapshot,
    invoices: [created, ...snapshot.invoices],
    processedCommands: [...(snapshot.processedCommands ?? []), command.commandId],
    outbox: [...(snapshot.outbox ?? []), event],
  };
}
