import type {
  Client,
  CollectionTask,
  Invoice,
  InvoiceDispute,
  Payment,
  PaymentPromise,
  TeamMember,
} from "../../domain/models";
import { daysFromDue, outstanding } from "../../domain/portfolio";

const dayMs = 86_400_000;
const dateDiff = (left: string, right: string) =>
  Math.round((new Date(left).valueOf() - new Date(right).valueOf()) / dayMs);

export interface SmartAction {
  invoiceId: string;
  clientName: string;
  title: string;
  reason: string;
  confidence: number;
}

export function buildSmartActions(input: {
  clients: Client[];
  invoices: Invoice[];
  promises: PaymentPromise[];
  disputes: InvoiceDispute[];
  tasks: CollectionTask[];
  today: string;
}): SmartAction[] {
  return input.invoices
    .filter((invoice) => !["paid", "cancelled"].includes(invoice.status))
    .map((invoice) => {
      const client = input.clients.find((item) => item.id === invoice.clientId);
      const delay = daysFromDue(invoice.dueAt, input.today);
      const dispute = input.disputes.find((item) =>
        item.invoiceId === invoice.id && item.status !== "resolved");
      const brokenPromise = input.promises.find((item) =>
        item.invoiceId === invoice.id &&
        (item.status === "broken" || item.promisedFor < input.today));
      const pendingTask = input.tasks.find((item) =>
        item.invoiceId === invoice.id && !item.completedAt);
      if (dispute) return {
        invoiceId: invoice.id, clientName: client?.name ?? "Cliente",
        title: "Resolver disputa antes de cobrar",
        reason: `${dispute.category ?? "incidencia"} abierta bloquea una gestión responsable`,
        confidence: 96,
      };
      if (brokenPromise) return {
        invoiceId: invoice.id, clientName: client?.name ?? "Cliente",
        title: "Renegociar promesa incumplida",
        reason: `compromiso vencido por ${brokenPromise.promisedAmount.toLocaleString()}`,
        confidence: 91,
      };
      if (delay > 30) return {
        invoiceId: invoice.id, clientName: client?.name ?? "Cliente",
        title: "Llamar y acordar un plan",
        reason: `${delay} días de atraso y saldo relevante`, confidence: 88,
      };
      return {
        invoiceId: invoice.id, clientName: client?.name ?? "Cliente",
        title: pendingTask ? "Completar seguimiento programado" : "Enviar recordatorio preventivo",
        reason: delay > 0 ? `${delay} días de atraso` : "vencimiento próximo",
        confidence: pendingTask ? 86 : 78,
      };
    })
    .sort((left, right) => right.confidence - left.confidence)
    .slice(0, 5);
}

export function predictPaymentDate(
  invoice: Invoice,
  invoices: Invoice[],
  payments: Payment[],
) {
  const delays = payments.flatMap((payment) => {
    const paidInvoice = invoices.find((item) => item.id === payment.invoiceId);
    return paidInvoice?.clientId === invoice.clientId
      ? [Math.max(0, dateDiff(payment.paidAt, paidInvoice.dueAt))]
      : [];
  }).sort((a, b) => a - b);
  const expectedDelay = delays.length ? delays[Math.floor(delays.length / 2)] : 7;
  const predicted = new Date(`${invoice.dueAt}T12:00:00Z`);
  predicted.setUTCDate(predicted.getUTCDate() + expectedDelay);
  return { date: predicted.toISOString().slice(0, 10), evidence: delays.length };
}

export interface PortfolioAnomaly {
  id: string;
  severity: "warning" | "critical";
  title: string;
  detail: string;
}

export function detectPortfolioAnomalies(
  clients: Client[], invoices: Invoice[], payments: Payment[],
): PortfolioAnomaly[] {
  const anomalies: PortfolioAnomaly[] = [];
  const references = new Map<string, Payment[]>();
  payments.forEach((payment) => {
    if (!payment.reference) return;
    references.set(payment.reference, [...(references.get(payment.reference) ?? []), payment]);
    const invoice = invoices.find((item) => item.id === payment.invoiceId);
    if (invoice && payment.amount > invoice.amount) anomalies.push({
      id: `overpayment:${payment.id}`, severity: "critical",
      title: "Pago mayor que la factura",
      detail: `${invoice.number}: revisar ${payment.reference ?? payment.id}`,
    });
  });
  references.forEach((items, reference) => {
    if (items.length > 1) anomalies.push({
      id: `duplicate:${reference}`, severity: "warning",
      title: "Referencia de pago repetida",
      detail: `${reference} aparece en ${items.length} pagos`,
    });
  });
  clients.forEach((client) => {
    const amounts = invoices.filter((item) => item.clientId === client.id)
      .map((item) => item.amount).sort((a, b) => a - b);
    if (amounts.length < 3) return;
    const median = amounts[Math.floor(amounts.length / 2)];
    invoices.filter((item) => item.clientId === client.id && item.amount > median * 2.5)
      .forEach((invoice) => anomalies.push({
        id: `unusual:${invoice.id}`, severity: "warning",
        title: "Factura fuera del patrón",
        detail: `${invoice.number} supera 2.5× la mediana de ${client.name}`,
      }));
  });
  return anomalies.slice(0, 6);
}

export function compareRecoveryPeriods(payments: Payment[], today: string, periodDays = 30) {
  const anchor = new Date(`${today}T12:00:00Z`).valueOf();
  const current = payments.filter((item) => {
    const age = (anchor - new Date(item.paidAt).valueOf()) / dayMs;
    return age >= 0 && age < periodDays;
  }).reduce((sum, item) => sum + item.amount, 0);
  const previous = payments.filter((item) => {
    const age = (anchor - new Date(item.paidAt).valueOf()) / dayMs;
    return age >= periodDays && age < periodDays * 2;
  }).reduce((sum, item) => sum + item.amount, 0);
  return { current, previous, change: previous ? Math.round((current / previous - 1) * 100) : 0 };
}

export function buildTeamGoals(
  clients: Client[], invoices: Invoice[], members: TeamMember[],
) {
  return members.filter((member) => ["collector", "sales"].includes(member.role))
    .map((member) => {
      const clientIds = new Set(clients.filter((client) =>
        client.salespersonId === member.id || client.salesperson === member.name).map((client) => client.id));
      const portfolio = invoices.filter((invoice) => clientIds.has(invoice.clientId))
        .reduce((sum, invoice) => sum + outstanding(invoice), 0);
      const target = Math.round(portfolio * 0.35);
      return { member, portfolio, target };
    });
}
