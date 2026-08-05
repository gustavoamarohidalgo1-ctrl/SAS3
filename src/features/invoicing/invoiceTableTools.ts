import type { Client, Invoice } from "../../domain/models";
import { outstanding } from "../../domain/portfolio";

const quote = (value: string | number) =>
  `"${String(value).replaceAll('"', '""')}"`;

export function buildInvoiceCsv(invoices: Invoice[], clients: Client[]) {
  const byClient = new Map(clients.map((client) => [client.id, client]));
  return [
    ["Factura", "Cliente", "Documento", "Vencimiento", "Estado", "Moneda", "Saldo"],
    ...invoices.map((invoice) => [
      invoice.number,
      byClient.get(invoice.clientId)?.name ?? "",
      byClient.get(invoice.clientId)?.ruc ?? "",
      invoice.dueAt,
      invoice.status,
      invoice.currency,
      outstanding(invoice),
    ]),
  ].map((row) => row.map(quote).join(",")).join("\n");
}

export function downloadInvoiceCsv(invoices: Invoice[], clients: Client[]) {
  const blob = new Blob([`\ufeff${buildInvoiceCsv(invoices, clients)}`], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `cartera-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function printInvoiceReport() {
  window.print();
}
