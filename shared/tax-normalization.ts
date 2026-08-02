export interface NormalizedTaxDocumentCore {
  externalId: string;
  clientTaxId: string;
  number: string;
  issuedAt: string;
  dueAt: string;
  currency: string;
  amount: number;
}

const fractionDigits: Record<string, number> = {
  PEN: 2,
  COP: 2,
  USD: 2,
  CLP: 0,
  MXN: 2,
};

function requiredString(
  value: unknown,
  field: string,
  documentIndex: number,
  maxLength: number,
) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(
      `Documento tributario ${documentIndex + 1}: falta ${field}.`,
    );
  }
  const normalized = value.trim();
  if (normalized.length > maxLength) {
    throw new Error(
      `Documento tributario ${documentIndex + 1}: ${field} supera ${maxLength} caracteres.`,
    );
  }
  return normalized;
}

function isoDate(value: unknown, field: string, index: number) {
  const date = requiredString(value, field, index, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(
      `Documento tributario ${index + 1}: ${field} no usa AAAA-MM-DD.`,
    );
  }
  return date;
}

export function normalizeTaxBatchCore(
  payload: unknown,
  expectedCurrency: string,
): NormalizedTaxDocumentCore[] {
  if (!(expectedCurrency in fractionDigits)) {
    throw new Error(`Moneda no soportada: ${expectedCurrency}.`);
  }
  const source = payload as { documents?: unknown };
  if (!Array.isArray(source?.documents)) {
    throw new Error("El gateway tributario no devolvió documents[].");
  }
  if (source.documents.length > 5000) {
    throw new Error("El lote tributario supera 5,000 documentos.");
  }

  return source.documents.map((value, index) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error(`Documento tributario ${index + 1}: forma inválida.`);
    }
    const item = value as Record<string, unknown>;
    const currency = requiredString(item.currency, "currency", index, 3);
    if (!(currency in fractionDigits)) {
      throw new Error(`Moneda no soportada: ${currency}.`);
    }
    if (currency !== expectedCurrency) {
      throw new Error(
        `Monedas incompatibles: ${expectedCurrency} y ${currency}.`,
      );
    }
    const amount = Number(item.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error(`Documento tributario ${index + 1}: monto inválido.`);
    }
    const factor = 10 ** fractionDigits[currency];
    const minorUnits = Math.round(
      (amount + Math.sign(amount) * Number.EPSILON) * factor,
    );
    if (
      !Number.isSafeInteger(minorUnits) ||
      minorUnits / factor !== amount
    ) {
      throw new Error(
        `Documento tributario ${index + 1}: precisión monetaria inválida.`,
      );
    }
    const issuedAt = isoDate(item.issuedAt, "issuedAt", index);
    const dueAt = isoDate(item.dueAt, "dueAt", index);
    if (dueAt < issuedAt) {
      throw new Error(
        `Documento tributario ${index + 1}: vencimiento anterior a emisión.`,
      );
    }
    return {
      externalId: requiredString(item.externalId, "externalId", index, 200),
      clientTaxId: requiredString(item.clientTaxId, "clientTaxId", index, 100),
      number: requiredString(item.number, "number", index, 100),
      issuedAt,
      dueAt,
      currency,
      amount,
    };
  });
}
