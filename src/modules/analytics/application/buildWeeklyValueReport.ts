import { addAmounts } from "../../../domain/money";
import type {
  CollectionTask,
  CurrencyCode,
  Payment,
  PaymentPromise,
} from "../../../domain/models";
import type { WeeklyValueReport } from "../../../domain/contracts/WorkspaceGateway";

function subtractDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() - days);
  return value.toISOString().slice(0, 10);
}

function isWithin(dateTime: string, start: string, end: string) {
  const date = dateTime.slice(0, 10);
  return date >= start && date <= end;
}

export function buildWeeklyValueReport({
  payments,
  promises,
  collectionTasks,
  currency,
  today,
}: {
  payments: Payment[];
  promises: PaymentPromise[];
  collectionTasks: CollectionTask[];
  currency: CurrencyCode;
  today: string;
}): WeeklyValueReport {
  const windowStart = subtractDays(today, 6);
  const recentPayments = payments.filter((payment) =>
    isWithin(payment.paidAt, windowStart, today),
  );
  const resolvedPromises = promises.filter(
    (promise) =>
      isWithin(promise.promisedFor, windowStart, today) &&
      promise.status !== "active",
  );
  const keptPromises = resolvedPromises.filter(
    (promise) => promise.status === "kept",
  ).length;
  const brokenPromises = resolvedPromises.length - keptPromises;

  return {
    windowStart,
    windowEnd: today,
    recoveredAmount: addAmounts(
      recentPayments.map((payment) => payment.amount),
      currency,
    ),
    paidInvoiceCount: new Set(
      recentPayments.map((payment) => payment.invoiceId),
    ).size,
    keptPromises,
    brokenPromises,
    promiseReliability: resolvedPromises.length
      ? Math.round((keptPromises / resolvedPromises.length) * 100)
      : undefined,
    completedTasks: collectionTasks.filter(
      (task) =>
        task.completedAt &&
        isWithin(task.completedAt, windowStart, today),
    ).length,
  };
}
