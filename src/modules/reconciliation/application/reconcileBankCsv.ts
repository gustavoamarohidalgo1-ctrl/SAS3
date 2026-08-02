import type { BankMovement, CurrencyCode, Invoice } from "../../../domain/models";
import { assertSameCurrency, normalizeAmount } from "../../../domain/money";
import { suggestBankMatch } from "./suggestBankMatch";

export interface CsvBankMovement {
  id: string;
  date: string;
  amount: number;
  currency: CurrencyCode;
  reference: string;
  matchedInvoiceId?: string;
  confidence: number;
}

/**
 * Parser CSV mínimo (RFC 4180 básico): campos separados por comas, con
 * soporte de campos entrecomillados (pueden contener comas) y comillas
 * escapadas como "". No soporta saltos de línea dentro de un campo.
 */
function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let index = 0;
  while (true) {
    let value = "";
    if (line[index] === '"') {
      index += 1;
      while (index < line.length) {
        const char = line[index];
        if (char === '"') {
          if (line[index + 1] === '"') {
            value += '"';
            index += 2;
          } else {
            index += 1;
            break;
          }
        } else {
          value += char;
          index += 1;
        }
      }
    } else {
      while (index < line.length && line[index] !== ",") {
        value += line[index];
        index += 1;
      }
    }
    cells.push(value);
    if (index >= line.length) {
      break;
    }
    index += 1; // consume la coma separadora
  }
  return cells;
}

/**
 * Valida la parte entera de un monto y la devuelve sin separadores de miles.
 * Reglas: un único tipo de separador de miles, primer grupo de 1-3 dígitos y
 * grupos siguientes de exactamente 3 dígitos. Devuelve undefined si es inválida.
 */
function normalizeIntegerPart(text: string): string | undefined {
  const negative = text.startsWith("-");
  const body = negative ? text.slice(1) : text;
  const separator = body.includes(".") ? "." : body.includes(",") ? "," : null;
  if (!separator) {
    return /^\d+$/.test(body) ? `${negative ? "-" : ""}${body}` : undefined;
  }
  if (body.includes(separator === "." ? "," : ".")) {
    return undefined; // mezcla de separadores de miles
  }
  const groups = body.split(separator);
  const valid =
    /^\d{1,3}$/.test(groups[0]) &&
    groups.slice(1).every((group) => /^\d{3}$/.test(group));
  return valid ? `${negative ? "-" : ""}${groups.join("")}` : undefined;
}

/**
 * Parsing de montos consciente de formato regional. Regla de desambiguación:
 * - Se aceptan dígitos con puntos y/o comas como separadores (y signo "-" inicial).
 * - El ÚLTIMO separador (punto o coma) es el decimal si tiene 1-2 dígitos tras
 *   él: "1250.00", "1250,00", "1,250.00" (en-US) y "1.250,00" (es-PE/latam).
 * - Si el último separador tiene exactamente 3 dígitos tras él, es de miles:
 *   válido cuando es el único separador del monto ("1,250" → 1250, "1.250" → 1250)
 *   o cuando se repite ("1.250.000"). Si convive con el otro separador
 *   ("1.250,000") el monto es ambiguo y se rechaza.
 * - Los grupos de miles deben tener exactamente 3 dígitos y un único tipo de
 *   separador; cualquier otro patrón se rechaza con error en vez de adivinar.
 */
function parseCsvAmount(raw: string, row: number): number {
  const invalid = () =>
    new Error(
      `Fila ${row}: monto inválido "${raw}". Usa formatos como 1250.00, 1,250.00 o 1.250,00.`,
    );
  const text = raw.trim();
  if (!/^-?\d[\d.,]*$/.test(text)) {
    throw invalid();
  }
  const lastSeparator = Math.max(text.lastIndexOf("."), text.lastIndexOf(","));
  let integerText = text;
  let fractionText = "";
  if (lastSeparator !== -1) {
    const separator = text[lastSeparator];
    const trailing = text.slice(lastSeparator + 1);
    const occurrences = text.split(separator).length - 1;
    const otherOccurrences =
      text.split(separator === "." ? "," : ".").length - 1;
    if (/^\d{1,2}$/.test(trailing)) {
      integerText = text.slice(0, lastSeparator);
      fractionText = trailing;
    } else if (/^\d{3}$/.test(trailing)) {
      if (occurrences === 1 && otherOccurrences > 0) {
        throw invalid(); // ambiguo: "1.250,000"
      }
      integerText = text; // separador de miles, sin decimales
    } else {
      throw invalid();
    }
  }
  const integerDigits = normalizeIntegerPart(integerText);
  if (integerDigits === undefined) {
    throw invalid();
  }
  const amount = Number(`${integerDigits}.${fractionText || "0"}`);
  if (!Number.isFinite(amount)) {
    throw invalid();
  }
  return amount;
}

/**
 * Hash FNV-1a (32 bits) sin dependencias. El id del movimiento se deriva SOLO
 * del contenido de la fila (fecha, monto, moneda y referencia), nunca de su
 * posición: re-importar el mismo CSV reordenado produce los mismos movimientos.
 */
function hashContent(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function reconcileBankCsv(
  csv: string,
  invoices: Invoice[],
  currency: CurrencyCode,
) {
  const lines = csv.trim().split(/\r?\n/);
  const header = parseCsvLine(lines[0] ?? "").map((cell) =>
    cell.trim().toLowerCase(),
  );
  if (!header.includes("fecha") || !header.includes("monto")) {
    throw new Error("El CSV debe incluir las columnas fecha, monto y referencia.");
  }
  invoices
    .filter((invoice) => ["pending", "promised"].includes(invoice.status))
    .forEach((invoice) => assertSameCurrency(currency, invoice.currency));
  return lines.slice(1).filter(Boolean).map((line, index): CsvBankMovement => {
    const cells = parseCsvLine(line).map((cell) => cell.trim());
    const amount = normalizeAmount(
      parseCsvAmount(cells[header.indexOf("monto")] ?? "", index + 2),
      currency,
    );
    if (amount <= 0) {
      throw new Error(`Fila ${index + 2}: el monto debe ser mayor que cero.`);
    }
    const date = cells[header.indexOf("fecha")] ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error(`Fila ${index + 2}: fecha inválida.`);
    }
    const reference = cells[header.indexOf("referencia")] ?? "";
    const fingerprint = hashContent(
      `${date}|${amount}|${currency}|${reference}`,
    );
    const movement: BankMovement = {
      id: `csv-${fingerprint}`,
      providerKey: "bank-csv-demo-v1",
      externalId: fingerprint,
      occurredAt: `${date}T12:00:00Z`,
      amount,
      currency,
      direction: "credit",
      reference,
      status: "pending",
      createdAt: `${date}T12:00:00Z`,
    };
    const suggestion = suggestBankMatch(movement, invoices);
    return {
      id: movement.id,
      date,
      amount,
      currency,
      reference,
      matchedInvoiceId: suggestion?.invoiceId,
      confidence: suggestion?.confidence ?? 0,
    };
  });
}
