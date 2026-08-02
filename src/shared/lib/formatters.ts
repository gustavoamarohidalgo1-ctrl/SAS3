import { daysFromDue } from "../../domain/portfolio";
import { currencyFractionDigits } from "../../domain/money";
import type { CurrencyCode, Invoice } from "../../domain/models";

const locales: Record<CurrencyCode, string> = {
  PEN: "es-PE",
  COP: "es-CO",
  USD: "es-EC",
  CLP: "es-CL",
  MXN: "es-MX",
};

const formatterCache = new Map<string, Intl.NumberFormat>();

function formatter(currency: CurrencyCode, compact: boolean) {
  const key = `${currency}:${compact}`;
  const cached = formatterCache.get(key);
  if (cached) return cached;
  const created = new Intl.NumberFormat(locales[currency], {
    notation: compact ? "compact" : "standard",
    style: "currency",
    currency,
    minimumFractionDigits: compact ? 0 : currencyFractionDigits[currency],
    maximumFractionDigits: compact ? 1 : currencyFractionDigits[currency],
  });
  formatterCache.set(key, created);
  return created;
}

export function formatMoney(amount: number, currency: CurrencyCode) {
  return formatter(currency, false).format(amount);
}

export function formatCompactMoney(amount: number, currency: CurrencyCode) {
  return formatter(currency, true).format(amount);
}

export function currencyInputStep(currency: CurrencyCode) {
  return currencyFractionDigits[currency] === 0 ? "1" : "0.01";
}

export function formatDate(date: string, locale = "es-PE") {
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}

export function invoiceStatusLabel(invoice: Invoice, today: string) {
  if (invoice.status === "paid") return "Pagada";
  if (invoice.status === "cancelled") return "Anulada";
  if (invoice.status === "promised") return "Promesa";
  const days = daysFromDue(invoice.dueAt, today);
  if (days > 0) return `${days} días vencida`;
  if (days === 0) return "Vence hoy";
  return `Vence en ${Math.abs(days)} días`;
}
