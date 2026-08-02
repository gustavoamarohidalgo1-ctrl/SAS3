import type { CurrencyCode } from "../models";

export interface CanonicalTaxDocument {
  externalId: string;
  clientTaxId: string;
  number: string;
  issuedAt: string;
  dueAt: string;
  currency: CurrencyCode;
  amount: number;
}

export interface TaxSyncWindow {
  organizationId: string;
  providerKey: string;
  currency: CurrencyCode;
  dateFrom: string;
  dateTo: string;
}

export interface TaxDocumentGateway {
  fetchReceivables(
    window: TaxSyncWindow,
  ): Promise<CanonicalTaxDocument[]>;
}
