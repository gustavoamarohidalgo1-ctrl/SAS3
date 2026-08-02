import type {
  Client,
  CreditEvaluation,
  Invoice,
  Payment,
  RiskLevel,
  CurrencyCode,
} from "./models";
import {
  addAmounts,
  assertSameCurrency,
  fromMinorUnits,
  normalizeAmount,
  toMinorUnits,
} from "./money";

export function daysFromDue(date: string, today: string) {
  const due = new Date(`${date}T12:00:00`);
  const reference = new Date(`${today}T12:00:00`);
  return Math.floor((reference.getTime() - due.getTime()) / 86_400_000);
}

export function outstanding(invoice: Invoice) {
  return normalizeAmount(
    invoice.outstandingAmount ?? invoice.amount,
    invoice.currency,
  );
}

export function riskForClient(
  client: Client,
  invoices: Invoice[],
  today: string,
): RiskLevel {
  const open = invoices.filter(
    (invoice) =>
      invoice.clientId === client.id &&
      ["pending", "promised"].includes(invoice.status),
  );
  open.forEach((invoice) =>
    assertSameCurrency(client.creditCurrency, invoice.currency),
  );
  const used = addAmounts(
    open.map((invoice) => outstanding(invoice)),
    client.creditCurrency,
  );
  const worstDelay = Math.max(
    0,
    ...open.map((item) => daysFromDue(item.dueAt, today)),
  );
  if (worstDelay > 30 || used >= client.creditLimit) return "critical";
  if (worstDelay > 0 || used >= client.creditLimit * 0.8) return "watch";
  return "healthy";
}

export function evaluateCredit(
  client: Client,
  invoices: Invoice[],
  requestedAmount: number,
  today: string,
): Omit<CreditEvaluation, "id" | "createdAt"> {
  const used = invoices
    .filter(
      (invoice) =>
        invoice.clientId === client.id &&
        ["pending", "promised"].includes(invoice.status),
    )
    .map((invoice) => {
      assertSameCurrency(client.creditCurrency, invoice.currency);
      return outstanding(invoice);
    });
  const usedAmount = addAmounts(used, client.creditCurrency);
  const availableCredit = fromMinorUnits(
    Math.max(
      0,
      toMinorUnits(client.creditLimit, client.creditCurrency) -
        toMinorUnits(usedAmount, client.creditCurrency),
    ),
    client.creditCurrency,
  );
  const normalizedRequested = normalizeAmount(
    requestedAmount,
    client.creditCurrency,
  );
  const risk = riskForClient(client, invoices, today);

  if (risk === "critical" || normalizedRequested > availableCredit) {
    return {
      clientId: client.id,
      requestedAmount: normalizedRequested,
      availableCredit,
      currency: client.creditCurrency,
      decision: "rejected",
      rationale:
        risk === "critical"
          ? "El cliente tiene deuda crítica o agotó su línea."
          : "El pedido supera el crédito disponible.",
    };
  }
  if (
    risk === "watch" ||
    toMinorUnits(normalizedRequested, client.creditCurrency) * 10 >
      toMinorUnits(availableCredit, client.creditCurrency) * 7
  ) {
    return {
      clientId: client.id,
      requestedAmount: normalizedRequested,
      availableCredit,
      currency: client.creditCurrency,
      decision: "review",
      rationale: "Requiere aprobación por atraso o uso elevado de la línea.",
    };
  }
  return {
    clientId: client.id,
    requestedAmount: normalizedRequested,
    availableCredit,
    currency: client.creditCurrency,
    decision: "approved",
    rationale: "Cuenta saludable y crédito suficiente.",
  };
}

export function collectionMetrics(
  invoices: Invoice[],
  payments: Payment[],
  currency: CurrencyCode,
  today: string,
) {
  invoices.forEach((invoice) => assertSameCurrency(currency, invoice.currency));
  payments.forEach((payment) => assertSameCurrency(currency, payment.currency));
  const open = invoices.filter((item) =>
    ["pending", "promised"].includes(item.status),
  );
  const portfolio = addAmounts(
    open.map((item) => outstanding(item)),
    currency,
  );
  const overdue = open.filter((item) => daysFromDue(item.dueAt, today) > 0);
  const overdueAmount = addAmounts(
    overdue.map((item) => outstanding(item)),
    currency,
  );
  const recovered = addAmounts(
    payments.map((item) => item.amount),
    currency,
  );
  const paidInvoices = invoices.filter((item) => item.status === "paid");
  const averageCollectionDays =
    paidInvoices.length === 0
      ? 0
      : Math.round(
          paidInvoices.reduce((sum, item) => {
            const payment = payments
              .filter((candidate) => candidate.invoiceId === item.id)
              .sort((a, b) => b.paidAt.localeCompare(a.paidAt))[0];
            if (!payment) return sum;
            const issue = new Date(`${item.issuedAt}T12:00:00`);
            const paid = new Date(`${payment.paidAt.slice(0, 10)}T12:00:00`);
            return sum + Math.max(0, (paid.getTime() - issue.getTime()) / 86_400_000);
          }, 0) / paidInvoices.length,
        );
  return {
    portfolio,
    overdue,
    overdueAmount,
    recovered,
    currency,
    averageCollectionDays,
  };
}
