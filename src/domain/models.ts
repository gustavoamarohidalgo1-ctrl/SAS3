export type RiskLevel = "healthy" | "watch" | "critical";
export type InvoiceStatus = "pending" | "promised" | "paid" | "cancelled";
export type MemberRole = "owner" | "admin" | "collector" | "sales";
export type CurrencyCode = "PEN" | "COP" | "USD" | "CLP" | "MXN";
export type CountryCode = "PE" | "CO" | "EC" | "CL" | "MX";
export type DataRegion = "south-america-west" | "north-america";
export interface RegionalSettings {
  countryCode: CountryCode;
  currency: CurrencyCode;
  timezone: string;
  locale: string;
  taxIdLabel: string;
  taxProvider: string;
  dataRegion: DataRegion;
  retentionDays: number;
}
export type PaymentMethod =
  | "transfer"
  | "yape"
  | "plin"
  | "cash"
  | "check";

export interface Client {
  id: string;
  name: string;
  ruc: string;
  contact: string;
  phone: string;
  email?: string;
  doNotContact?: boolean;
  whatsappOptInAt?: string;
  creditLimit: number;
  creditCurrency: CurrencyCode;
  salespersonId?: string;
  salesperson: string;
  risk: RiskLevel;
}

export interface Invoice {
  id: string;
  number: string;
  clientId: string;
  issuedAt: string;
  dueAt: string;
  amount: number;
  outstandingAmount?: number;
  currency: CurrencyCode;
  status: InvoiceStatus;
  promiseDate?: string;
}

export type TaxDocumentReviewStatus = "pending" | "imported" | "rejected";

export interface StagedTaxDocument {
  id: string;
  providerKey: string;
  externalId: string;
  clientTaxId: string;
  number: string;
  issuedAt: string;
  dueAt: string;
  amount: number;
  currency: CurrencyCode;
  status: TaxDocumentReviewStatus;
  importedInvoiceId?: string;
  reviewedAt?: string;
  rejectionReason?: string;
  createdAt: string;
}

export type BankMovementStatus = "pending" | "reconciled" | "ignored";
export type BankMovementDirection = "credit" | "debit";

export interface BankMovement {
  id: string;
  providerKey: string;
  externalId: string;
  occurredAt: string;
  amount: number;
  currency: CurrencyCode;
  direction: BankMovementDirection;
  reference: string;
  status: BankMovementStatus;
  matchedInvoiceId?: string;
  reconciledPaymentId?: string;
  reviewedAt?: string;
  reconciledAt?: string;
  ignoredReason?: string;
  createdAt: string;
}

export interface CollectionTask {
  id: string;
  invoiceId?: string;
  title: string;
  priority: "low" | "medium" | "high";
  dueAt?: string;
  completedAt?: string;
  outcome?: string;
  createdAt: string;
  assignedTo?: string;
  ruleId?: string;
  scheduledFor?: string;
}

export interface InvoiceDispute {
  id: string;
  invoiceId: string;
  reason: string;
  status: "open" | "resolving" | "resolved";
  resolvedAt?: string;
  createdAt: string;
  assignedTo?: string;
  category?: "amount" | "delivery" | "document" | "tax" | "other";
  disputedAmount?: number;
  dueAt?: string;
  resolution?: string;
}

export interface CollectionRule {
  id: string;
  name: string;
  offsetDays: number;
  channel: "whatsapp" | "email" | "task";
  templateName?: string;
  active: boolean;
  requireHumanApproval: boolean;
  createdAt: string;
  updatedAt?: string;
  version?: number;
}

export interface Payment {
  id: string;
  invoiceId: string;
  amount: number;
  currency: CurrencyCode;
  paidAt: string;
  method: PaymentMethod;
  reference?: string;
}

export interface PaymentPromise {
  id: string;
  invoiceId: string;
  promisedFor: string;
  promisedAmount: number;
  currency: CurrencyCode;
  note?: string;
  status: "active" | "kept" | "broken";
  createdAt: string;
}

export interface CreditEvaluation {
  id: string;
  clientId: string;
  requestedAmount: number;
  availableCredit: number;
  currency: CurrencyCode;
  decision: "approved" | "rejected" | "review";
  rationale: string;
  createdAt: string;
}

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: MemberRole;
  organizationName: string;
}

export interface TeamMember {
  id: string;
  name: string;
  role: MemberRole;
  createdAt: string;
}

export interface SalesOrder {
  id: string;
  clientId: string;
  salespersonId?: string;
  number: string;
  amount: number;
  currency: CurrencyCode;
  status:
    | "pending_approval"
    | "approved"
    | "rejected"
    | "fulfilled"
    | "cancelled";
  rationale?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  invoiceId?: string;
  createdAt: string;
}

export interface WorkspaceNotification {
  id: string;
  kind: "promise" | "invoice" | "privacy" | "incident" | "system";
  severity: "info" | "warning" | "critical";
  title: string;
  detail: string;
  entityId?: string;
  readAt?: string;
  createdAt: string;
}

export interface SecureDocument {
  id: string;
  clientId: string;
  invoiceId?: string;
  kind: "invoice" | "statement" | "privacy_export";
  fileName: string;
  status:
    | "pending"
    | "processing"
    | "ready"
    | "expiring"
    | "failed"
    | "expired";
  checksumSha256?: string;
  failureReason?: string;
  expiresAt?: string;
  createdAt: string;
}

export interface AdministrativeAuditEntry {
  id: string;
  actorName: string;
  entityType: string;
  entityId: string;
  action: string;
  createdAt: string;
}

export interface PortfolioImportJob {
  id: string;
  fileName: string;
  status: "queued" | "processing" | "completed" | "failed" | "cancelled";
  totalRows: number;
  processedRows: number;
  importedRows: number;
  skippedRows: number;
  failedRows: number;
  lastError?: string;
  createdAt: string;
}

export interface WorkspaceSearchResult {
  key: string;
  kind: "client" | "invoice" | "order" | "audit";
  title: string;
  detail: string;
  occurredAt?: string;
}

export interface MessageEvent {
  id: string;
  clientId: string;
  invoiceId?: string;
  direction: "inbound" | "outbound";
  channel: string;
  body?: string;
  templateName?: string;
  status: "queued" | "sent" | "delivered" | "read" | "failed" | "received";
  createdAt: string;
  sentAt?: string;
  lastError?: string;
}

export interface MessageTemplate {
  id: string;
  name: string;
  language: string;
  status: "approved";
  category?: string;
}

export interface MessageTemplateDraft {
  id: string;
  name: string;
  language: string;
  category: string;
  body: string;
  variables: string[];
  status:
    | "draft"
    | "pending_provider"
    | "processing_provider"
    | "retry_scheduled"
    | "approved"
    | "rejected"
    | "provider_rejected"
    | "dead_letter";
  failureReason?: string;
  updatedAt: string;
}

export interface ImportResult {
  imported: number;
  skipped: number;
  errors: string[];
  queued?: boolean;
  jobId?: string;
}
