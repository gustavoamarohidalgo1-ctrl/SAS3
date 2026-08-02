import type { CanonicalTaxDocument } from "../../../domain/contracts/TaxDocumentGateway";
import type { CurrencyCode } from "../../../domain/models";
import { normalizeTaxBatchCore } from "../../../../shared/tax-normalization";

export function normalizeTaxBatch(
  payload: unknown,
  expectedCurrency: CurrencyCode,
): CanonicalTaxDocument[] {
  return normalizeTaxBatchCore(
    payload,
    expectedCurrency,
  ) as CanonicalTaxDocument[];
}
