import type {
  BankMovementDirection,
  CurrencyCode,
} from "../models";

export interface CanonicalBankMovement {
  externalId: string;
  occurredAt: string;
  amount: number;
  currency: CurrencyCode;
  direction: BankMovementDirection;
  reference: string;
}

export interface BankSyncWindow {
  organizationId: string;
  providerKey: string;
  currency: CurrencyCode;
  dateFrom: string;
  dateTo: string;
}

export interface BankMovementGateway {
  fetchMovements(
    window: BankSyncWindow,
  ): Promise<CanonicalBankMovement[]>;
}
