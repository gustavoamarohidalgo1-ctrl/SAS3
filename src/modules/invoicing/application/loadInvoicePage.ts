import type {
  InvoicePage,
  InvoicePageQuery,
} from "../../../domain/contracts/WorkspaceGateway";
import { daysFromDue } from "../../../domain/portfolio";
import type { Client, Invoice } from "../../../domain/models";

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;

function afterCursor(invoice: Invoice, query: InvoicePageQuery) {
  if (!query.cursor) return true;
  return (
    invoice.dueAt > query.cursor.dueAt ||
    (invoice.dueAt === query.cursor.dueAt && invoice.id > query.cursor.id)
  );
}

export function loadInvoicePage(
  invoices: Invoice[],
  clients: Client[],
  query: InvoicePageQuery,
  today: string,
): InvoicePage {
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE),
  );
  const search = query.search.trim().toLocaleLowerCase();
  const clientsById = new Map(clients.map((client) => [client.id, client]));
  const filtered = invoices
    .filter((invoice) => {
      const client = clientsById.get(invoice.clientId);
      if (!client) return false;
      const matchesSearch =
        search.length === 0 ||
        `${invoice.number} ${client.name} ${client.ruc}`
          .toLocaleLowerCase()
          .includes(search);
      const matchesStatus =
        query.status === "all" ||
        invoice.status === query.status ||
        (query.status === "overdue" &&
          ["pending", "promised"].includes(invoice.status) &&
          daysFromDue(invoice.dueAt, today) > 0);
      return matchesSearch && matchesStatus;
    })
    .sort(
      (left, right) =>
        left.dueAt.localeCompare(right.dueAt) ||
        left.id.localeCompare(right.id),
    );
  const pageRows = filtered
    .filter((invoice) => afterCursor(invoice, query))
    .slice(0, pageSize + 1);
  const visible = pageRows.slice(0, pageSize);
  const last = visible.at(-1);
  const clientIds = new Set(visible.map((invoice) => invoice.clientId));

  return {
    invoices: visible,
    clients: clients.filter((client) => clientIds.has(client.id)),
    totalCount: filtered.length,
    hasMore: pageRows.length > pageSize,
    nextCursor:
      pageRows.length > pageSize && last
        ? { dueAt: last.dueAt, id: last.id }
        : undefined,
  };
}
