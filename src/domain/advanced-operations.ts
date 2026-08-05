import type { Client, Invoice, Payment, TeamMember } from "./models";
import { outstanding } from "./portfolio";

export interface PaymentAllocation {
  invoiceId: string;
  invoiceNumber: string;
  amount: number;
  remaining: number;
}

export function allocatePayment(invoices: Invoice[], amount: number): PaymentAllocation[] {
  let available = Math.max(0, amount);
  return [...invoices]
    .filter((invoice) => !["paid", "cancelled"].includes(invoice.status))
    .sort((left, right) => left.dueAt.localeCompare(right.dueAt))
    .flatMap((invoice) => {
      if (available <= 0) return [];
      const balance = outstanding(invoice);
      const applied = Math.min(balance, available);
      available -= applied;
      return [{ invoiceId: invoice.id, invoiceNumber: invoice.number,
        amount: applied, remaining: balance - applied }];
    });
}

export function previewImport(content: string) {
  const lines = content.trim().split(/\r?\n/u).filter(Boolean);
  if (lines.length < 2) return { rows: 0, valid: 0, errors: ["El archivo no contiene datos."] };
  const headers = lines[0].split(",").map((item) => item.trim().toLowerCase());
  const required = ["ruc", "factura", "monto", "vencimiento"];
  const missing = required.filter((field) => !headers.includes(field));
  const valid = lines.slice(1).filter((line) => {
    const cells = line.split(",");
    const amount = Number(cells[headers.indexOf("monto")]);
    return cells.length === headers.length && Number.isFinite(amount) && amount > 0;
  }).length;
  return { rows: lines.length - 1, valid, errors: missing.map((field) => `Falta ${field}`) };
}

export function forecastCash(invoices: Invoice[], payments: Payment[], today: string) {
  const collected = payments.reduce((sum, payment) => sum + payment.amount, 0);
  const open = invoices.filter((invoice) => !["paid", "cancelled"].includes(invoice.status));
  const dueSoon = open.filter((invoice) => invoice.dueAt >= today)
    .reduce((sum, invoice) => sum + outstanding(invoice), 0);
  const overdue = open.filter((invoice) => invoice.dueAt < today)
    .reduce((sum, invoice) => sum + outstanding(invoice), 0);
  const base = Math.round(dueSoon * .72 + overdue * .38);
  return {
    conservative: Math.round(base * .72), base,
    optimistic: Math.round(base * 1.24), historicalCollected: collected,
  };
}

export function clientRiskProbability(client: Client, invoices: Invoice[], today: string) {
  const related = invoices.filter((invoice) => invoice.clientId === client.id &&
    !["paid", "cancelled"].includes(invoice.status));
  const overdue = related.filter((invoice) => invoice.dueAt < today);
  const balance = related.reduce((sum, invoice) => sum + outstanding(invoice), 0);
  const exposure = client.creditLimit > 0 ? balance / client.creditLimit : 0;
  const score = Math.min(96, Math.round(overdue.length * 14 + exposure * 45 +
    (client.risk === "critical" ? 24 : client.risk === "watch" ? 10 : 0)));
  const factors = [
    overdue.length ? `${overdue.length} facturas vencidas` : "sin vencimientos",
    `${Math.round(exposure * 100)}% de línea utilizada`,
    `riesgo declarado ${client.risk}`,
  ];
  return { score, factors };
}

export function recommendContact(client: Client) {
  if (client.whatsappOptInAt && !client.doNotContact) {
    return { channel: "WhatsApp", window: "10:00–12:00", reason: "consentimiento vigente" };
  }
  if (client.email && !client.doNotContact) {
    return { channel: "Correo", window: "08:00–10:00", reason: "correo disponible" };
  }
  return { channel: "Llamada manual", window: "15:00–17:00", reason: "requiere revisión humana" };
}

export function simulateRecovery(invoices: Invoice[], selectedIds: string[]) {
  const selected = new Set(selectedIds);
  const amount = invoices.filter((invoice) => selected.has(invoice.id))
    .reduce((sum, invoice) => sum + outstanding(invoice), 0);
  return { accounts: selected.size, amount, expected: Math.round(amount * .68) };
}

export function assignPortfolio(clients: Client[], members: TeamMember[]) {
  const eligible = members.filter((member) => ["collector", "sales"].includes(member.role));
  if (!eligible.length) return [];
  return clients.map((client, index) => ({ client, member: eligible[index % eligible.length] }));
}

export function webhookBackoff(attempt: number) {
  return Math.min(3_600, 30 * 2 ** Math.max(0, attempt - 1));
}
