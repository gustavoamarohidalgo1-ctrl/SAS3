import { createContext, useContext } from "react";
import type {
  Client,
  CreditEvaluation,
  CurrentUser,
  ImportResult,
  Invoice,
  PaymentMethod,
  CurrencyCode,
  RegionalSettings,
  StagedTaxDocument,
  BankMovement,
  CollectionRule,
  CollectionTask,
  InvoiceDispute,
  TeamMember,
  MessageEvent,
  SalesOrder,
  WorkspaceNotification,
  SecureDocument,
  AdministrativeAuditEntry,
  PortfolioImportJob,
  MessageTemplateDraft,
  WorkspaceSearchResult,
} from "../../domain/models";
import type { CobraClaroSnapshot } from "../../domain/contracts/CobraClaroRepository";
import type { ActivationFunnel } from "../../domain/contracts/ActivationFunnelGateway";
import type {
  TaxDocumentReviewResult,
  TaxSyncResult,
  BankMovementReviewResult,
  BankSyncResult,
  PortfolioSummary,
  PortfolioWindow,
  WeeklyValueReport,
  InvoicePage,
  InvoicePageQuery,
  ClientPage,
  ClientPageQuery,
  ClientActivityPage,
  ClientActivityPageQuery,
  CreditEvaluationDecision,
  ClientRiskSummary,
  OperationsWindow,
  TaxDocumentPage,
  TaxDocumentPageQuery,
} from "../../domain/contracts/WorkspaceGateway";
import type { OperationalHealth } from "../../domain/contracts/OperationalHealth";
import type { CollectionRuleVersionItem, CollectionRuleVersionRequest, FinancialApprovalItem,
  FinancialApprovalRequest, FinancialOperationsConsole,
  FinancialPolicyExplanation } from "../../domain/contracts/FinancialControl";
import type {
  ApiClient,
  ApiClientSecret,
} from "../../domain/contracts/ApiClientGateway";
import type { CreateApiClientInput } from "../../modules/integrations/application/manageApiClients";
import type { CurrentSubscription } from "../../domain/contracts/SubscriptionGateway";
import type {
  MfaStatus,
  TotpEnrollment,
} from "../../domain/contracts/IdentityGateway";
import type { EnterpriseEvolutionConsole, NextEvolutionConsole, OperationalImprovementConsole, OperationalWorkItem, StrategicExpansionConsole,
  StrategyExperimentRequest } from "../../domain/contracts/OperationalPlatform";

export interface CobraClaroStore extends CobraClaroSnapshot {
  clients: Client[];
  user: CurrentUser | null;
  loading: boolean;
  workspaceError: string | null;
  runtime: "local" | "supabase";
  enabledCapabilities: string[];
  currency: CurrencyCode;
  region: RegionalSettings;
  taxDocuments: StagedTaxDocument[];
  bankMovements: BankMovement[];
  collectionTasks: CollectionTask[];
  invoiceDisputes: InvoiceDispute[];
  collectionRules: CollectionRule[];
  teamMembers: TeamMember[];
  messageEvents: MessageEvent[];
  messageTemplates: import("../../domain/models").MessageTemplate[];
  whatsappConnected: boolean;
  operationsWindow: OperationsWindow;
  operationalHealth: OperationalHealth | null;
  loadFinancialApprovalQueue?: () => Promise<FinancialApprovalItem[]>;
  requestFinancialApproval?: (request: FinancialApprovalRequest) => Promise<void>;
  decideFinancialApproval?: (approvalId: string, decision: "approve" | "reject",
    note: string) => Promise<void>;
  requestPaymentRefund?: (paymentId: string, amount: number, reason: string) => Promise<void>;
  submitCollectionRuleVersion?: (request: CollectionRuleVersionRequest) => Promise<void>;
  loadCollectionRuleVersionQueue?: () => Promise<CollectionRuleVersionItem[]>;
  decideCollectionRuleVersion?: (versionId: string, decision: "publish" | "reject",
    note: string) => Promise<void>;
  detectPaymentReconciliationExceptions?: () => Promise<number>;
  loadFinancialOperationsConsole?: () => Promise<FinancialOperationsConsole>;
  closeAccountingPeriod?: (periodId: string, reason: string) => Promise<void>;
  reconcilePaymentSettlement?: (settlementId: string) => Promise<void>;
  requestFinancialExport?: (periodId: string, erpKey: string) => Promise<string>;
  requestFinancialEvidenceExport?: (periodId: string) => Promise<string>;
  explainFinancialBlock?: (operation: string, amount: number,
    currency: string) => Promise<FinancialPolicyExplanation>;
  requestFinancialArchive?: (from: string, to: string, reason: string) => Promise<string>;
  loadOperationalImprovementConsole?: () => Promise<OperationalImprovementConsole>;
  saveWorkspaceView?: (name: string, capability: string, query: Record<string, unknown>,
    shared: boolean) => Promise<string>;
  createOperationalWorkItem?: (sourceType: string, sourceKey: string, title: string,
    detail: string, priority: OperationalWorkItem["priority"], slaDueAt?: string) => Promise<string>;
  completeOperationalWorkItem?: (itemId: string, outcome: string, version: number) => Promise<void>;
  requestCollectionStrategyBacktest?: (name: string, configuration: Record<string, unknown>,
    startedOn: string, endedOn: string) => Promise<string>;
  createCollectionStrategyExperiment?: (request: StrategyExperimentRequest) => Promise<string>;
  registerTrustedDevice?: (fingerprintHash: string, providerReference: string,
    displayName: string) => Promise<string>;
  requestJustInTimeAccess?: (permission: string, reason: string, durationMinutes: number) => Promise<string>;
  submitIntegrationApproval?: (name: string, providerKey: string,
    environment: "sandbox" | "production", capabilities: string[]) => Promise<string>;
  configureRetentionPolicy?: (categoryDays: Record<string, number>, legalBasis: string) => Promise<string>;
  scheduleOperationalReport?: (name: string, type: string, recurrence: string,
    deliveryReference: string) => Promise<string>;
  configureFeatureFlagLifecycle?: (flagKey: string, successMetric: string,
    expiresAt: string) => Promise<void>;
  configureNotificationPreferences?: (channels: string[], eventTypes: string[],
    quietStart: string, quietEnd: string, timezone: string) => Promise<void>;
  registerPushSubscriptionReference?: (providerReference: string, endpointHash: string,
    deviceLabel: string) => Promise<string>;
  configureFiscalCalendar?: (name: string, startsMonth: number, closeDay: number) => Promise<string>;
  renewPresenceLease?: (capability: string, entityType?: string, entityId?: string) => Promise<string>;
  loadEnterpriseEvolutionConsole?: () => Promise<EnterpriseEvolutionConsole>;
  configureEnterpriseCapability?: (capability: string, config: Record<string, unknown>) => Promise<string>;
  requestEnterpriseOperation?: (operation: string, payload: Record<string, unknown>, idempotencyKey: string) => Promise<string>;
  transitionBulkOperation?: (operationId: string, action: "submit" | "approve" | "undo") => Promise<void>;
  decideEnterpriseRequest?: (type: "financial_adjustment" | "protected_export" | "cold_storage",
    requestId: string, decision: "approve" | "reject") => Promise<void>;
  loadStrategicExpansionConsole?: () => Promise<StrategicExpansionConsole>;
  configureStrategicCapability?: (capability: string, config: Record<string, unknown>) => Promise<string>;
  requestStrategicOperation?: (operation: string, payload: Record<string, unknown>, idempotencyKey: string) => Promise<string>;
  decideStrategicRequest?: (type: "financial" | "privacy_security", requestId: string,
    decision: "approve" | "reject") => Promise<void>;
  loadNextEvolutionConsole?: () => Promise<NextEvolutionConsole>;
  configureNextEvolution?: (capability: string, config: Record<string, unknown>) => Promise<string>;
  requestNextEvolution?: (operation: string, payload: Record<string, unknown>, idempotencyKey: string) => Promise<string>;
  decideNextEvolution?: (type: "activation" | "policy" | "model" | "marketplace" | "country" | "forecast",
    requestId: string, decision: "approve" | "reject") => Promise<void>;
  portfolioSummary: PortfolioSummary;
  clientRiskSummary: ClientRiskSummary;
  portfolioWindow: PortfolioWindow;
  weeklyValueReport: WeeklyValueReport;
  salesOrders: SalesOrder[];
  notifications: WorkspaceNotification[];
  secureDocuments: SecureDocument[];
  administrativeAudit: AdministrativeAuditEntry[];
  importJobs: PortfolioImportJob[];
  messageTemplateDrafts: MessageTemplateDraft[];
  invoicePage: InvoicePage | null;
  invoicePageLoading: boolean;
  loadInvoicePage: (query: InvoicePageQuery) => Promise<void>;
  loadClientPage: (query: ClientPageQuery) => Promise<ClientPage>;
  loadClientActivityPage: (
    query: ClientActivityPageQuery,
  ) => Promise<ClientActivityPage>;
  loadTaxDocumentPage: (
    query: TaxDocumentPageQuery,
  ) => Promise<TaxDocumentPage>;
  loadActivationFunnel: () => Promise<ActivationFunnel>;
  searchWorkspace: (query: string) => Promise<WorkspaceSearchResult[]>;
  today: string;
  subscription: CurrentSubscription;
  organizationMemberCount: number;
  loadMfaStatus: () => Promise<MfaStatus>;
  beginTotpEnrollment: (friendlyName: string) => Promise<TotpEnrollment>;
  verifyTotp: (factorId: string, code: string) => Promise<MfaStatus>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  terminateOtherSessions: () => Promise<void>;
  createInvoice: (
    invoice: Omit<
      Invoice,
      "id" | "status" | "issuedAt" | "outstandingAmount"
    >,
  ) => Promise<void>;
  registerPayment: (
    invoiceId: string,
    amount: number,
    method: PaymentMethod,
    reference?: string,
  ) => Promise<void>;
  registerBulkPayments: (
    invoiceIds: string[],
    method: PaymentMethod,
    reference?: string,
  ) => Promise<void>;
  registerPromise: (
    invoiceId: string,
    promisedFor: string,
    promisedAmount: number,
    note?: string,
  ) => Promise<void>;
  addEvaluation: (
    evaluation: Omit<CreditEvaluation, "id" | "createdAt">,
  ) => Promise<CreditEvaluationDecision>;
  importCsv: (csv: string) => Promise<ImportResult>;
  syncTaxDocuments: (
    dateFrom: string,
    dateTo: string,
  ) => Promise<TaxSyncResult>;
  reviewTaxDocument: (
    stagedDocumentId: string,
    decision: "import" | "reject",
    rejectionReason?: string,
  ) => Promise<TaxDocumentReviewResult>;
  refreshWorkspace: () => Promise<void>;
  syncBankMovements: (
    dateFrom: string,
    dateTo: string,
  ) => Promise<BankSyncResult>;
  reviewBankMovement: (
    movementId: string,
    decision: "reconcile" | "ignore",
    invoiceId?: string,
    ignoredReason?: string,
  ) => Promise<BankMovementReviewResult>;
  completeCollectionTask: (taskId: string, outcome?: string) => Promise<void>;
  createInvoiceDispute: (
    invoiceId: string,
    reason: string,
    details?: Pick<InvoiceDispute, "category" | "disputedAmount" | "dueAt">,
  ) => Promise<void>;
  updateInvoiceDispute: (
    disputeId: string,
    status: InvoiceDispute["status"],
    resolution?: string,
  ) => Promise<void>;
  saveCollectionRule: (
    rule: Pick<
      CollectionRule,
      | "name"
      | "offsetDays"
      | "channel"
      | "templateName"
      | "active"
      | "requireHumanApproval"
    > & { id?: string },
  ) => Promise<void>;
  saveClient: (
    client: Pick<
      Client,
      | "name"
      | "ruc"
      | "contact"
      | "phone"
      | "email"
      | "creditLimit"
      | "creditCurrency"
      | "doNotContact"
    > & { id?: string },
  ) => Promise<void>;
  archiveClient: (clientId: string) => Promise<void>;
  recordWhatsappConsent: (
    clientId: string,
    granted: boolean,
    source: "web_form" | "written" | "verbal_recorded" | "imported",
    evidenceRef: string,
  ) => Promise<void>;
  createSalesOrder: (
    clientId: string,
    number: string,
    amount: number,
  ) => Promise<void>;
  reviewSalesOrder: (
    orderId: string,
    decision: "approve" | "reject",
    rationale: string,
  ) => Promise<void>;
  transitionSalesOrder: (
    orderId: string,
    transition: "fulfill" | "cancel",
    rationale: string,
    invoiceId?: string,
  ) => Promise<void>;
  assignClientSalesperson: (
    clientId: string,
    salespersonId?: string,
  ) => Promise<void>;
  inviteMember: (
    email: string,
    role: Exclude<TeamMember["role"], "owner">,
  ) => Promise<void>;
  updateMemberRole: (
    memberId: string,
    role: Exclude<TeamMember["role"], "owner">,
  ) => Promise<void>;
  sendWhatsappMessage: (
    clientId: string,
    invoiceId: string | undefined,
    templateName: string,
  ) => Promise<void>;
  saveMessageTemplateDraft: (
    name: string,
    language: string,
    category: string,
    body: string,
  ) => Promise<void>;
  submitMessageTemplate: (templateId: string) => Promise<void>;
  setNotificationState: (
    notificationId: string,
    action: "read" | "dismiss" | "snooze" | "restore",
    snoozedUntil?: string,
  ) => Promise<void>;
  cancelPortfolioImport: (jobId: string, reason: string) => Promise<void>;
  createPortalLink: (clientId: string) => Promise<string>;
  requestSecureDocument: (
    clientId: string,
    invoiceId: string | undefined,
    kind: "invoice" | "statement" | "privacy_export",
  ) => Promise<void>;
  downloadSecureDocument: (
    documentId: string,
  ) => Promise<import("../../domain/contracts/WorkspaceGateway").SecureDocumentDownload>;
  cancelInvoice: (invoiceId: string, reason: string) => Promise<void>;
  createPrivacyRequest: (
    requestType:
      | "access"
      | "correction"
      | "deletion"
      | "opposition"
      | "portability"
      | "export",
    clientId: string,
    note?: string,
  ) => Promise<void>;
  createPrivacyIncident: (detectedAt: string, summary: string) => Promise<void>;
  loadPrivacyWorkQueue: () => Promise<
    import("../../domain/contracts/WorkspaceGateway").PrivacyWorkQueue
  >;
  updatePrivacyRequest: (
    requestId: string,
    action: "verify_identity" | "start_review" | "complete" | "reject" | "extend",
    note?: string,
    artifactPath?: string,
  ) => Promise<void>;
  updatePrivacyIncident: (
    incidentId: string,
    action: "contain" | "report" | "notify_subjects" | "close",
    details: Record<string, unknown>,
  ) => Promise<void>;
  loadApiClients: () => Promise<ApiClient[]>;
  createApiClient: (input: CreateApiClientInput) => Promise<ApiClientSecret>;
  rotateApiClient: (apiClient: ApiClient) => Promise<ApiClientSecret>;
  revokeApiClient: (apiClient: ApiClient) => Promise<void>;
  resetDemo: () => Promise<void>;
}

export const CobraClaroContext = createContext<CobraClaroStore | null>(null);

export function useCobraClaro() {
  const value = useContext(CobraClaroContext);
  if (!value) throw new Error("useCobraClaro requiere CobraClaroProvider.");
  return value;
}
