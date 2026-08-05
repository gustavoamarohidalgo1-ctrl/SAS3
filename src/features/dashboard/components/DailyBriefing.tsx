import { ArrowRight, CalendarClock, CheckCircle2, CloudSun, TriangleAlert } from "lucide-react";
import type { Client, CurrencyCode, Invoice, Payment, PaymentPromise } from "../../../domain/models";
import { daysFromDue, outstanding } from "../../../domain/portfolio";
import { formatMoney } from "../../../shared/lib/formatters";

function cashForecast(
  invoices: Invoice[],
  clients: Client[],
  payments: Payment[],
  today: string,
) {
  const paidInvoiceIds = new Set(payments.map((payment) => payment.invoiceId));
  const historicalDelay = payments.flatMap((payment) => {
    const invoice = invoices.find((item) => item.id === payment.invoiceId);
    if (!invoice) return [];
    return [Math.max(0, Math.round((new Date(payment.paidAt).valueOf() -
      new Date(invoice.dueAt).valueOf()) / 86_400_000))];
  });
  const averageDelay = historicalDelay.length
    ? Math.round(historicalDelay.reduce((sum, delay) => sum + delay, 0) / historicalDelay.length) : 7;
  const anchor = new Date(`${today}T12:00:00Z`).valueOf();
  const horizons = [7, 30, 90] as const;
  return horizons.map((days) => {
    const amount = invoices.filter((invoice) => !paidInvoiceIds.has(invoice.id) &&
      !["paid", "cancelled"].includes(invoice.status)).reduce((sum, invoice) => {
      const expected = new Date(`${invoice.dueAt}T12:00:00Z`).valueOf() + averageDelay * 86_400_000;
      if (expected > anchor + days * 86_400_000) return sum;
      const risk = clients.find((client) => client.id === invoice.clientId)?.risk;
      const probability = invoice.status === "promised" ? .86 : risk === "critical" ? .42 : risk === "watch" ? .64 : .78;
      return sum + outstanding(invoice) * probability;
    }, 0);
    return { days, amount: Math.round(amount), confidence: days === 7 ? 82 : days === 30 ? 72 : 61 };
  });
}

export function DailyBriefing({
  clients,
  invoices,
  payments,
  promises,
  currency,
  today,
  onOpenOperations,
}: {
  clients: Client[];
  invoices: Invoice[];
  payments: Payment[];
  promises: PaymentPromise[];
  currency: CurrencyCode;
  today: string;
  onOpenOperations: () => void;
}) {
  const overdue = invoices.filter((invoice) => !["paid", "cancelled"].includes(invoice.status) &&
    daysFromDue(invoice.dueAt, today) > 0);
  const dueToday = invoices.filter((invoice) => !["paid", "cancelled"].includes(invoice.status) &&
    invoice.dueAt === today).length;
  const brokenPromises = promises.filter((promise) => promise.status === "broken" ||
    (promise.status === "active" && promise.promisedFor < today)).length;
  const forecast = cashForecast(invoices, clients, payments, today);
  return (
    <section className="daily-briefing">
      <div className="daily-briefing-copy">
        <span className="daily-weather"><CloudSun size={16} /> RESUMEN AUTOMÁTICO DEL DÍA</span>
        <h2>{overdue.length ? `${overdue.length} cuentas merecen atención` : "Tu cartera comienza al día"}</h2>
        <p>{dueToday} vencen hoy · {brokenPromises} promesas requieren revisión · {formatMoney(
          overdue.reduce((sum, invoice) => sum + outstanding(invoice), 0), currency,
        )} están vencidos.</p>
        <button onClick={onOpenOperations}>Abrir bandeja priorizada <ArrowRight size={16} /></button>
      </div>
      <div className="cash-horizon-grid">
        {forecast.map((item) => <article key={item.days}>
          <div><CalendarClock size={16} /><span>Próximos {item.days} días</span></div>
          <strong>{formatMoney(item.amount, currency)}</strong>
          <small>{item.confidence}% de confianza · estimación explicable</small>
          <i><span style={{ width: `${item.confidence}%` }} /></i>
        </article>)}
      </div>
      <div className={`daily-health ${brokenPromises || overdue.length ? "attention" : "healthy"}`}>
        {brokenPromises || overdue.length ? <TriangleAlert /> : <CheckCircle2 />}
      </div>
    </section>
  );
}
