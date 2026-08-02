import type { Invoice, PaymentPromise } from "../../domain/models";
import { daysFromDue, outstanding } from "../../domain/portfolio";
import { formatMoney } from "../../shared/lib/formatters";

export function buildLocalCollectionTasks(
  invoices: Invoice[],
  promises: PaymentPromise[],
  today: string,
  completed: string[],
) {
  const overdueTasks = invoices
    .filter(
      (invoice) =>
        ["pending", "promised"].includes(invoice.status) &&
        daysFromDue(invoice.dueAt, today) > 0,
    )
    .map((invoice) => ({
      id: `collect-${invoice.id}`,
      invoiceId: invoice.id,
      priority: daysFromDue(invoice.dueAt, today) > 30 ? "Alta" : "Media",
      action: `Contactar por factura ${invoice.number}`,
      detail:
        `${daysFromDue(invoice.dueAt, today)} días · ` +
        formatMoney(outstanding(invoice), invoice.currency),
    }));
  const promiseTasks = promises
    .filter((promise) => promise.status === "broken")
    .map((promise) => ({
      id: `promise-${promise.id}`,
      invoiceId: promise.invoiceId,
      priority: "Alta",
      action: "Promesa de pago incumplida",
      detail:
        `${promise.promisedFor} · ` +
        formatMoney(promise.promisedAmount, promise.currency),
    }));
  return [...promiseTasks, ...overdueTasks].filter(
    (task) => !completed.includes(task.id),
  );
}
