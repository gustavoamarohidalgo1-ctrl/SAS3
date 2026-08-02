export interface NormalizedBankMovementCore {
  externalId: string;
  occurredAt: string;
  amount: number;
  currency: string;
  direction: "credit" | "debit";
  reference: string;
}

const fractionDigits: Record<string, number> = {
  PEN: 2,
  COP: 2,
  USD: 2,
  CLP: 0,
  MXN: 2,
};

function boundedString(
  value: unknown,
  field: string,
  index: number,
  maxLength: number,
  required = true,
): string {
  if (typeof value !== "string") {
    if (!required && value == null) return "";
    throw new Error(`Movimiento bancario ${index + 1}: falta ${field}.`);
  }
  const normalized = value.trim();
  if (required && !normalized) {
    throw new Error(`Movimiento bancario ${index + 1}: falta ${field}.`);
  }
  if (normalized.length > maxLength) {
    throw new Error(
      `Movimiento bancario ${index + 1}: ${field} supera ${maxLength} caracteres.`,
    );
  }
  return normalized;
}

export function normalizeBankBatchCore(
  payload: unknown,
  expectedCurrency: string,
): NormalizedBankMovementCore[] {
  if (!(expectedCurrency in fractionDigits)) {
    throw new Error(`Moneda no soportada: ${expectedCurrency}.`);
  }
  const source = payload as { movements?: unknown };
  if (!Array.isArray(source?.movements)) {
    throw new Error("El gateway bancario no devolvió movements[].");
  }
  if (source.movements.length > 5000) {
    throw new Error("El lote bancario supera 5,000 movimientos.");
  }

  return source.movements.map((value, index) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error(`Movimiento bancario ${index + 1}: forma inválida.`);
    }
    const item = value as Record<string, unknown>;
    const currency = boundedString(item.currency, "currency", index, 3);
    if (currency !== expectedCurrency) {
      throw new Error(
        `Monedas incompatibles: ${expectedCurrency} y ${currency}.`,
      );
    }
    const amount = Number(item.amount);
    const factor = 10 ** fractionDigits[currency];
    const minorUnits = Math.round(
      (amount + Math.sign(amount) * Number.EPSILON) * factor,
    );
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !Number.isSafeInteger(minorUnits) ||
      minorUnits / factor !== amount
    ) {
      throw new Error(
        `Movimiento bancario ${index + 1}: monto o precisión inválidos.`,
      );
    }
    const occurredAt = boundedString(
      item.occurredAt,
      "occurredAt",
      index,
      35,
    );
    if (
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(
        occurredAt,
      ) ||
      Number.isNaN(Date.parse(occurredAt))
    ) {
      throw new Error(
        `Movimiento bancario ${index + 1}: occurredAt inválido.`,
      );
    }
    if (item.direction !== "credit" && item.direction !== "debit") {
      throw new Error(
        `Movimiento bancario ${index + 1}: direction inválida.`,
      );
    }
    return {
      externalId: boundedString(item.externalId, "externalId", index, 200),
      occurredAt,
      amount,
      currency,
      direction: item.direction,
      reference: boundedString(
        item.reference,
        "reference",
        index,
        500,
        false,
      ),
    };
  });
}
