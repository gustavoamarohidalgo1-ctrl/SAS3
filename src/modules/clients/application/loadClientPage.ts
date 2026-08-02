import type {
  ClientPage,
  ClientPageQuery,
  ClientPortfolioItem,
} from "../../../domain/contracts/WorkspaceGateway";
import { addAmounts, subtractAmounts } from "../../../domain/money";
import {
  daysFromDue,
  outstanding,
  riskForClient,
} from "../../../domain/portfolio";
import type { Client, Invoice } from "../../../domain/models";

const DEFAULT_PAGE_SIZE = 24;
const MAX_PAGE_SIZE = 100;

function nameKey(client: Client) {
  return client.name.trim().toLocaleLowerCase();
}

function afterCursor(client: Client, query: ClientPageQuery) {
  if (!query.cursor) return true;
  const key = nameKey(client);
  return (
    key > query.cursor.nameKey ||
    (key === query.cursor.nameKey && client.id > query.cursor.id)
  );
}

function portfolioItem(
  client: Client,
  invoices: Invoice[],
  today: string,
): ClientPortfolioItem {
  const open = invoices.filter(
    (invoice) =>
      invoice.clientId === client.id &&
      ["pending", "promised"].includes(invoice.status),
  );
  const outstandingAmount = addAmounts(
    open.map((invoice) => outstanding(invoice)),
    client.creditCurrency,
  );
  const overdue = open.filter(
    (invoice) => daysFromDue(invoice.dueAt, today) > 0,
  );
  return {
    client,
    outstandingAmount,
    availableCredit: subtractAmounts(
      client.creditLimit,
      Math.min(client.creditLimit, outstandingAmount),
      client.creditCurrency,
    ),
    openInvoiceCount: open.length,
    overdueInvoiceCount: overdue.length,
    worstDelayDays: Math.max(
      0,
      ...overdue.map((invoice) => daysFromDue(invoice.dueAt, today)),
    ),
    risk: riskForClient(client, invoices, today),
  };
}

export function loadClientPage(
  clients: Client[],
  invoices: Invoice[],
  query: ClientPageQuery,
  today: string,
): ClientPage {
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE),
  );
  const search = query.search.trim().toLocaleLowerCase();
  const pagePlusOne = clients
    .filter(
      (client) =>
        search.length === 0 ||
        `${client.name} ${client.ruc}`
          .toLocaleLowerCase()
          .includes(search),
    )
    .sort(
      (left, right) =>
        nameKey(left).localeCompare(nameKey(right)) ||
        left.id.localeCompare(right.id),
    )
    .filter((client) => afterCursor(client, query))
    .slice(0, pageSize + 1);
  const visible = pagePlusOne.slice(0, pageSize);
  const last = visible.at(-1);

  return {
    items: visible.map((client) => portfolioItem(client, invoices, today)),
    hasMore: pagePlusOne.length > pageSize,
    nextCursor:
      pagePlusOne.length > pageSize && last
        ? { nameKey: nameKey(last), id: last.id }
        : undefined,
  };
}
