import type { ReadApiCall } from "./read-api-contract";

const supportedCurrencies = new Set(["PEN", "COP", "USD", "CLP", "MXN"]);
const notice =
  "Datos sintéticos de CobraClaro. No representan una organización real.";

function dateAtOffset(now: Date, days: number) {
  const value = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days),
  );
  return value.toISOString().slice(0, 10);
}

function sandboxClients(currency: string) {
  return [
    {
      id: "00000000-0000-4000-8000-000000000101",
      name: "Comercial Demo Andina",
      risk: "healthy",
      phone: null,
      taxId: "DEMO-CLIENT-001",
      contactName: "Contacto Sintético Uno",
      creditLimit: 25000,
      creditCurrency: currency,
    },
    {
      id: "00000000-0000-4000-8000-000000000102",
      name: "Distribuidora Ejemplo Pacífico",
      risk: "watch",
      phone: null,
      taxId: "DEMO-CLIENT-002",
      contactName: "Contacto Sintético Dos",
      creditLimit: 18000,
      creditCurrency: currency,
    },
    {
      id: "00000000-0000-4000-8000-000000000103",
      name: "Servicios Ficticios del Norte",
      risk: "critical",
      phone: null,
      taxId: "DEMO-CLIENT-003",
      contactName: "Contacto Sintético Tres",
      creditLimit: 12000,
      creditCurrency: currency,
    },
  ] as const;
}

function sandboxInvoices(currency: string, now: Date) {
  const clients = sandboxClients(currency);
  return [
    {
      id: "00000000-0000-4000-8000-000000000201",
      dueAt: dateAtOffset(now, -20),
      amount: 6200,
      client: clients[2],
      number: "DEMO-F001-0001",
      status: "pending",
      clientId: clients[2].id,
      currency,
      issuedAt: dateAtOffset(now, -50),
      outstandingAmount: 6200,
    },
    {
      id: "00000000-0000-4000-8000-000000000202",
      dueAt: dateAtOffset(now, 3),
      amount: 8300,
      client: clients[1],
      number: "DEMO-F001-0002",
      status: "promised",
      clientId: clients[1].id,
      currency,
      issuedAt: dateAtOffset(now, -27),
      outstandingAmount: 8300,
    },
    {
      id: "00000000-0000-4000-8000-000000000203",
      dueAt: dateAtOffset(now, 15),
      amount: 4000,
      client: clients[0],
      number: "DEMO-F001-0003",
      status: "pending",
      clientId: clients[0].id,
      currency,
      issuedAt: dateAtOffset(now, -15),
      outstandingAmount: 4000,
    },
    {
      id: "00000000-0000-4000-8000-000000000204",
      dueAt: dateAtOffset(now, -5),
      amount: 4800,
      client: clients[0],
      number: "DEMO-F001-0004",
      status: "paid",
      clientId: clients[0].id,
      currency,
      issuedAt: dateAtOffset(now, -35),
      outstandingAmount: 0,
    },
  ] as const;
}

function page<T extends { id: string }>(
  items: readonly T[],
  pageSize: number,
  cursorId: unknown,
) {
  const cursorIndex =
    typeof cursorId === "string"
      ? items.findIndex((item) => item.id === cursorId)
      : -1;
  const start = cursorIndex >= 0 ? cursorIndex + 1 : 0;
  const selected = items.slice(start, start + pageSize);
  return {
    selected,
    hasMore: start + selected.length < items.length,
  };
}

export function createSandboxReadApiData(
  call: ReadApiCall,
  currency: string,
  now: Date,
): unknown {
  if (!supportedCurrencies.has(currency) || !Number.isFinite(now.getTime())) {
    throw new TypeError("La configuración regional del sandbox no es válida.");
  }
  if (call.resource === "portfolio") {
    return {
      sandbox: true,
      notice,
      currency,
      openInvoiceCount: 3,
      portfolio: 18500,
      overdueInvoiceCount: 1,
      overdueAmount: 6200,
      recovered: 4800,
      activePromiseCount: 1,
      activePromiseAmount: 8300,
      averageCollectionDays: 31,
      computedAt: now.toISOString(),
    };
  }
  if (call.resource === "client-risks") {
    return {
      sandbox: true,
      notice,
      totalClients: 3,
      healthyClients: 1,
      watchClients: 1,
      criticalClients: 1,
      computedAt: now.toISOString(),
    };
  }

  const args = call.args ?? {};
  const search = String(args.search_text ?? "").toLocaleLowerCase("es");
  const pageSize = Number(args.page_size);
  if (call.resource === "invoices") {
    const status = String(args.status_filter ?? "all");
    const today = now.toISOString().slice(0, 10);
    const filtered = sandboxInvoices(currency, now).filter((invoice) => {
      const matchesSearch =
        !search ||
        invoice.number.toLocaleLowerCase("es").includes(search) ||
        invoice.client.name.toLocaleLowerCase("es").includes(search);
      const matchesStatus =
        status === "all" ||
        invoice.status === status ||
        (status === "overdue" &&
          invoice.outstandingAmount > 0 &&
          invoice.dueAt < today);
      return matchesSearch && matchesStatus;
    });
    const result = page(filtered, pageSize, args.cursor_id);
    const last = result.selected.at(-1);
    return {
      sandbox: true,
      notice,
      items: result.selected,
      hasMore: result.hasMore,
      nextCursor:
        result.hasMore && last ? { dueAt: last.dueAt, id: last.id } : null,
      totalCount: filtered.length,
    };
  }

  const clients = sandboxClients(currency)
    .filter(
      (client) =>
        !search ||
        client.name.toLocaleLowerCase("es").includes(search) ||
        client.taxId.toLocaleLowerCase("es").includes(search),
    )
    .map((client) => {
      const invoices = sandboxInvoices(currency, now).filter(
        (invoice) => invoice.clientId === client.id,
      );
      const open = invoices.filter((invoice) => invoice.outstandingAmount > 0);
      const overdue = open.filter(
        (invoice) => invoice.dueAt < now.toISOString().slice(0, 10),
      );
      return {
        client,
        totalOutstanding: open.reduce(
          (sum, invoice) => sum + invoice.outstandingAmount,
          0,
        ),
        overdueAmount: overdue.reduce(
          (sum, invoice) => sum + invoice.outstandingAmount,
          0,
        ),
        openInvoiceCount: open.length,
        overdueInvoiceCount: overdue.length,
        oldestDueAt: open[0]?.dueAt ?? null,
      };
    });
  const cursorId =
    typeof args.cursor_id === "string" ? args.cursor_id : undefined;
  const flattened = clients.map((item) => ({ ...item, id: item.client.id }));
  const result = page(flattened, pageSize, cursorId);
  const selected = result.selected.map((item) => ({
    client: item.client,
    totalOutstanding: item.totalOutstanding,
    overdueAmount: item.overdueAmount,
    openInvoiceCount: item.openInvoiceCount,
    overdueInvoiceCount: item.overdueInvoiceCount,
    oldestDueAt: item.oldestDueAt,
  }));
  const last = selected.at(-1);
  return {
    sandbox: true,
    notice,
    items: selected,
    hasMore: result.hasMore,
    nextCursor:
      result.hasMore && last
        ? {
            nameKey: last.client.name.toLocaleLowerCase("es"),
            id: last.client.id,
          }
        : null,
    totalCount: clients.length,
  };
}
