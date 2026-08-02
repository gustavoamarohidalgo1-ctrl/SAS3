import type { CanonicalBankMovement } from "../../../domain/contracts/BankMovementGateway";
import type { CurrencyCode } from "../../../domain/models";
import { normalizeBankBatchCore } from "../../../../shared/bank-normalization";

export function normalizeBankBatch(
  payload: unknown,
  expectedCurrency: CurrencyCode,
): CanonicalBankMovement[] {
  return normalizeBankBatchCore(
    payload,
    expectedCurrency,
  ) as CanonicalBankMovement[];
}
