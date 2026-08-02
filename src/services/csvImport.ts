import type {
  Client,
  CurrencyCode,
  ImportResult,
  Invoice,
} from "../domain/models";
import { assertSameCurrency, normalizeAmount } from "../domain/money";

function parseCsvLine(line: string) {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      cells.push(current.trim());
      current = "";
    } else {
      current += character;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function importInvoicesCsv(
  csv: string,
  clients: Client[],
  existing: Invoice[],
  currency: CurrencyCode,
  createId: () => string = () => crypto.randomUUID(),
): { result: ImportResult; invoices: Invoice[] } {
  const lines = csv
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.trim());
  const result: ImportResult = { imported: 0, skipped: 0, errors: [] };
  if (lines.length < 2) {
    return {
      result: { ...result, errors: ["El archivo no contiene filas de datos."] },
      invoices: [],
    };
  }

  const header = parseCsvLine(lines[0]).map((cell) => cell.toLowerCase());
  const required = ["ruc", "factura", "monto", "emision", "vencimiento"];
  const missing = required.filter((name) => !header.includes(name));
  if (missing.length) {
    return {
      result: {
        ...result,
        errors: [`Faltan columnas: ${missing.join(", ")}.`],
      },
      invoices: [],
    };
  }

  const imported: Invoice[] = [];
  const knownNumbers = new Set(existing.map((item) => item.number));
  lines.slice(1).forEach((line, rowIndex) => {
    const cells = parseCsvLine(line);
    const value = (name: string) => cells[header.indexOf(name)]?.trim() ?? "";
    const client = clients.find((item) => item.ruc === value("ruc"));
    const number = value("factura");
    const rawAmount = Number(value("monto").replace(/[^\d.-]/g, ""));
    const issuedAt = value("emision");
    const dueAt = value("vencimiento");
    const row = rowIndex + 2;

    if (!client) {
      result.errors.push(`Fila ${row}: no existe cliente con RUC ${value("ruc")}.`);
      return;
    }
    try {
      assertSameCurrency(currency, client.creditCurrency);
    } catch {
      result.errors.push(
        `Fila ${row}: la moneda del cliente no coincide con la importación.`,
      );
      return;
    }
    if (!number || !Number.isFinite(rawAmount) || rawAmount <= 0) {
      result.errors.push(`Fila ${row}: factura o monto inválido.`);
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(issuedAt) || !/^\d{4}-\d{2}-\d{2}$/.test(dueAt)) {
      result.errors.push(`Fila ${row}: usa fechas con formato AAAA-MM-DD.`);
      return;
    }
    if (knownNumbers.has(number)) {
      result.skipped += 1;
      return;
    }
    knownNumbers.add(number);
    const amount = normalizeAmount(rawAmount, currency);
    imported.push({
      id: `inv-import-${createId()}`,
      number,
      clientId: client.id,
      issuedAt,
      dueAt,
      amount,
      currency,
      outstandingAmount: amount,
      status: "pending",
    });
    result.imported += 1;
  });
  return { result, invoices: imported };
}
