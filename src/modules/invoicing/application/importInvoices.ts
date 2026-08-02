import type {
  CobraClaroSnapshot,
  DomainEvent,
} from "../../../domain/contracts/CobraClaroRepository";
import type { Invoice } from "../../../domain/models";

export interface ImportInvoicesCommand {
  commandId: string;
  eventId: string;
  occurredAt: string;
  invoices: Invoice[];
}

export function importInvoices(
  snapshot: CobraClaroSnapshot,
  command: ImportInvoicesCommand,
): CobraClaroSnapshot {
  if (snapshot.processedCommands?.includes(command.commandId)) return snapshot;
  if (command.invoices.length === 0) return snapshot;

  const knownNumbers = new Set(snapshot.invoices.map((invoice) => invoice.number));
  const uniqueInvoices = command.invoices.filter((invoice) => {
    if (knownNumbers.has(invoice.number)) return false;
    knownNumbers.add(invoice.number);
    return true;
  });
  if (uniqueInvoices.length === 0) return snapshot;

  const event: DomainEvent = {
    id: command.eventId,
    type: "invoices.imported.v1",
    aggregateId: command.commandId,
    occurredAt: command.occurredAt,
    payload: {
      count: uniqueInvoices.length,
      invoiceIds: uniqueInvoices.map((invoice) => invoice.id),
      currencies: [
        ...new Set(uniqueInvoices.map((invoice) => invoice.currency)),
      ],
    },
  };

  return {
    ...snapshot,
    invoices: [...uniqueInvoices, ...snapshot.invoices],
    processedCommands: [...(snapshot.processedCommands ?? []), command.commandId],
    outbox: [...(snapshot.outbox ?? []), event],
  };
}
