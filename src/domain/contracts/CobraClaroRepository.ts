import type {
  Client,
  CreditEvaluation,
  Invoice,
  Payment,
  PaymentPromise,
} from "../models";

export interface DomainEvent {
  id: string;
  type: string;
  aggregateId: string;
  occurredAt: string;
  payload: Record<string, unknown>;
  publishedAt?: string;
}

export interface CobraClaroSnapshot {
  clients?: Client[];
  invoices: Invoice[];
  payments: Payment[];
  promises: PaymentPromise[];
  evaluations: CreditEvaluation[];
  processedCommands?: string[];
  outbox?: DomainEvent[];
}

export interface CobraClaroRepository {
  load(): CobraClaroSnapshot | null;
  save(snapshot: CobraClaroSnapshot): void;
  clear(): void;
}
