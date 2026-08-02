import { toMinorUnits } from "../../../domain/money";
import { outstanding } from "../../../domain/portfolio";
import type { BankMovement, Invoice } from "../../../domain/models";

export interface BankMatchSuggestion {
  invoiceId: string;
  confidence: 82 | 94 | 100;
  reason:
    | "reference_and_exact_amount"
    | "reference_and_partial_amount"
    | "unique_exact_amount";
}

function comparableReference(value: string): string {
  return value.toUpperCase().replace(/[^0-9A-Z]/g, "");
}

/**
 * Busca el número de factura en la referencia exigiendo límites de token:
 * permite separadores no alfanuméricos entre los caracteres del número
 * ("F001-100", "F001 100"), pero el número no puede estar precedido ni
 * seguido de otro dígito o letra. Así, la factura "F001-10" ya no coincide
 * con una referencia que paga "F001-100" (subcadena seguida de un dígito).
 */
function referenceIncludesNumber(
  reference: string,
  invoiceNumber: string,
): boolean {
  const number = comparableReference(invoiceNumber);
  if (number.length < 3) {
    return false;
  }
  const pattern = number.split("").join("[^0-9A-Z]*");
  return new RegExp(`(^|[^0-9A-Z])${pattern}($|[^0-9A-Z])`, "i").test(
    reference,
  );
}

export function suggestBankMatch(
  movement: BankMovement,
  invoices: Invoice[],
): BankMatchSuggestion | undefined {
  if (movement.status !== "pending" || movement.direction !== "credit") {
    return undefined;
  }
  const movementMinor = toMinorUnits(movement.amount, movement.currency);
  const eligible = invoices.filter((invoice) => {
    if (invoice.status === "paid" || invoice.currency !== movement.currency) {
      return false;
    }
    return movementMinor <= toMinorUnits(outstanding(invoice), invoice.currency);
  });
  const referenceMatches = eligible.filter((invoice) =>
    referenceIncludesNumber(movement.reference, invoice.number),
  );
  if (referenceMatches.length === 1) {
    const invoice = referenceMatches[0];
    const exact =
      movementMinor === toMinorUnits(outstanding(invoice), invoice.currency);
    return {
      invoiceId: invoice.id,
      confidence: exact ? 100 : 94,
      reason: exact
        ? "reference_and_exact_amount"
        : "reference_and_partial_amount",
    };
  }
  const exactMatches = eligible.filter(
    (invoice) =>
      movementMinor === toMinorUnits(outstanding(invoice), invoice.currency),
  );
  if (exactMatches.length === 1) {
    return {
      invoiceId: exactMatches[0].id,
      confidence: 82,
      reason: "unique_exact_amount",
    };
  }
  return undefined;
}
