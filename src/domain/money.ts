import type { CurrencyCode } from "./models";

export const currencyFractionDigits: Record<CurrencyCode, number> = {
  PEN: 2,
  COP: 2,
  USD: 2,
  CLP: 0,
  MXN: 2,
};

const supportedCurrencies = Object.keys(
  currencyFractionDigits,
) as CurrencyCode[];

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return (
    typeof value === "string" &&
    supportedCurrencies.includes(value as CurrencyCode)
  );
}

export function parseCurrency(value: unknown): CurrencyCode {
  if (!isCurrencyCode(value)) {
    throw new Error(`Moneda no soportada: ${String(value)}.`);
  }
  return value;
}

export function toMinorUnits(amount: number, currency: CurrencyCode): number {
  if (!Number.isFinite(amount)) throw new Error("El importe no es finito.");
  const factor = 10 ** currencyFractionDigits[currency];
  const minorUnits = Math.round(
    (amount + Math.sign(amount) * Number.EPSILON) * factor,
  );
  if (!Number.isSafeInteger(minorUnits)) {
    throw new Error("El importe excede la precisión monetaria segura.");
  }
  return minorUnits;
}

export function fromMinorUnits(
  minorUnits: number,
  currency: CurrencyCode,
): number {
  if (!Number.isSafeInteger(minorUnits)) {
    throw new Error("Las unidades menores deben ser un entero seguro.");
  }
  return minorUnits / 10 ** currencyFractionDigits[currency];
}

export function normalizeAmount(
  amount: number,
  currency: CurrencyCode,
): number {
  return fromMinorUnits(toMinorUnits(amount, currency), currency);
}

export function addAmounts(
  amounts: number[],
  currency: CurrencyCode,
): number {
  const total = amounts.reduce((sum, amount) => {
    const next = sum + toMinorUnits(amount, currency);
    if (!Number.isSafeInteger(next)) {
      throw new Error("La suma excede la precisión monetaria segura.");
    }
    return next;
  }, 0);
  return fromMinorUnits(total, currency);
}

export function subtractAmounts(
  minuend: number,
  subtrahend: number,
  currency: CurrencyCode,
): number {
  return fromMinorUnits(
    toMinorUnits(minuend, currency) - toMinorUnits(subtrahend, currency),
    currency,
  );
}

export function assertSameCurrency(
  expected: CurrencyCode,
  actual: CurrencyCode,
) {
  if (expected !== actual) {
    throw new Error(`Monedas incompatibles: ${expected} y ${actual}.`);
  }
}
