import type { Invoice } from "./models";
import { normalizeAmount } from "./money";
import { outstanding } from "./portfolio";
import { ApplicationError } from "./errors/ApplicationError";

export const POSITIVE_AMOUNT_MESSAGE = "El monto debe ser mayor que cero.";

export function assertPositiveAmount(
  amount: number,
  message = POSITIVE_AMOUNT_MESSAGE,
): void {
  if (amount <= 0) {
    throw new ApplicationError("INVALID_AMOUNT", message, 422);
  }
}

export function exceedsOutstandingBalance(
  invoice: Invoice,
  amount: number,
): boolean {
  return normalizeAmount(amount, invoice.currency) > outstanding(invoice);
}
