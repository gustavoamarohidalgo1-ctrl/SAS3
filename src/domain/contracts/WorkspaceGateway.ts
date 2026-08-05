import type {
  Client, CreditEvaluation, Invoice,
  PaymentMethod,
  CurrencyCode,
  StagedTaxDocument,
  BankMovement,
  CollectionRule,
  CollectionTask,
  InvoiceDispute,
  RiskLevel,
  MessageEvent,
  MessageTemplate,
  TeamMember,
  SalesOrder,
  WorkspaceNotification,
  SecureDocument,
  AdministrativeAuditEntry,
  PortfolioImportJob,
  MessageTemplateDraft,
  WorkspaceSearchResult,
} from "../models";
import type { CobraClaroSnapshot } from "./CobraClaroRepository";
import type { ActivationFunnelGateway } from "./ActivationFunnelGateway";
import type { OperationalHealth } from "./OperationalHealth";
import type { FinancialControlGateway } from "./FinancialControl"; import type { OperationalPlatformGateway } from "./OperationalPlatform";
export interface WorkspaceData {
  clients: Client[];
  snapshot: CobraClaroSnapshot;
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
  taxDocuments: StagedTaxDocument[];
  bankMovements: BankMovement[];
  collectionTasks: CollectionTask[];
  invoiceDisputes: InvoiceDispute[];
  collectionRules: CollectionRule[];
  messageEvents: MessageEvent[];
  messageTemplates: MessageTemplate[];
  whatsappConnected: boolean;
  operationsWindow: OperationsWindow;
  operationalHealth?: OperationalHealth;
}
export type CommercialWorkspaceData = Pick<
  WorkspaceData,
  | "salesOrders"
  | "notifications"
  | "secureDocuments"
  | "administrativeAudit"
  | "importJobs"
  | "messageTemplateDrafts"
>;

export interface CreateSalesOrderCommand {
  commandId: string;
  clientId: string;
  number: string;
  amount: number;
  currency: CurrencyCode;
}

export interface ReviewSalesOrderCommand {
  commandId: string;
  orderId: string;
  decision: "approve" | "reject";
  rationale: string;
}

export interface AssignClientSalespersonCommand {
  commandId: string;
  clientId: string;
  salespersonId?: string;
}

export interface TransitionSalesOrderCommand {
  commandId: string;
  orderId: string;
  transition: "fulfill" | "cancel";
  rationale: string;
  invoiceId?: string;
}

export interface SecureDocumentDownload {
  url: string;
  fileName: string;
  checksumSha256: string;
  expiresAt: string;
}

export interface OperationsWindow {
  pendingTaskCount: number;
  openDisputeCount: number;
  tasksTruncated: boolean;
  disputesTruncated: boolean;
}

export interface PortfolioSummary {
  currency: CurrencyCode;
  openInvoiceCount: number;
  portfolio: number;
  overdueInvoiceCount: number;
  overdueAmount: number;
  recovered: number;
  recoveredThisMonth: number;
  activePromiseCount: number;
  activePromiseAmount: number;
  averageCollectionDays: number;
  promiseKeptRate?: number;
  collectionEffectiveness?: number;
  baselineCollectionDays?: number;
  attributableRecovered?: number;
  computedAt: string;
}

export interface ClientRiskSummary {
  totalClients: number;
  healthyClients: number;
  watchClients: number;
  criticalClients: number;
  computedAt: string;
}

export interface PortfolioWindow {
  openLimit: number;
  recentPaidLimit: number;
  openTruncated: boolean;
  recentPaidTruncated: boolean;
}

export interface WeeklyValueReport {
  windowStart: string;
  windowEnd: string;
  recoveredAmount: number;
  paidInvoiceCount: number;
  keptPromises: number;
  brokenPromises: number;
  promiseReliability?: number;
  completedTasks: number;
}

export type InvoicePageStatus =
  | "all"
  | "pending"
  | "promised"
  | "paid"
  | "cancelled"
  | "overdue";

export interface InvoicePageCursor {
  dueAt: string;
  id: string;
}

export interface InvoicePageQuery {
  search: string;
  status: InvoicePageStatus;
  pageSize?: number;
  cursor?: InvoicePageCursor;
}

export interface InvoicePage {
  invoices: Invoice[];
  clients: Client[];
  totalCount?: number;
  hasMore: boolean;
  nextCursor?: InvoicePageCursor;
}

export interface ClientPageCursor {
  nameKey: string;
  id: string;
}

export interface ClientPageQuery {
  search: string;
  pageSize?: number;
  cursor?: ClientPageCursor;
}

export interface ClientPortfolioItem {
  client: Client;
  outstandingAmount: number;
  availableCredit: number;
  openInvoiceCount: number;
  overdueInvoiceCount: number;
  worstDelayDays: number;
  risk: RiskLevel;
}

export interface ClientPage {
  items: ClientPortfolioItem[];
  hasMore: boolean;
  nextCursor?: ClientPageCursor;
}

export type ClientActivityKind =
  | "invoice"
  | "payment"
  | "promise"
  | "message"
  | "dispute"
  | "task"
  | "credit_evaluation"
  | "commercial_event";

export interface ClientActivityCursor {
  occurredAt: string;
  key: string;
}

export interface ClientActivityItem {
  id: string;
  key: string;
  kind: ClientActivityKind;
  occurredAt: string;
  title: string;
  detail: string;
  status?: string;
  amount?: number;
  currency?: CurrencyCode;
  invoiceId?: string;
}

export interface ClientActivityPage {
  items: ClientActivityItem[];
  hasMore: boolean;
  nextCursor?: ClientActivityCursor;
}

export interface ClientActivityPageQuery {
  clientId: string;
  pageSize?: number;
  cursor?: ClientActivityCursor;
}

export interface TaxDocumentPageCursor {
  createdAt: string;
  id: string;
}

export interface TaxDocumentPageQuery {
  pageSize?: number;
  cursor?: TaxDocumentPageCursor;
}

export interface TaxDocumentPage {
  items: StagedTaxDocument[];
  hasMore: boolean;
  nextCursor?: TaxDocumentPageCursor;
}

export interface WorkspaceQueryGateway extends ActivationFunnelGateway {
  loadWorkspace(): Promise<WorkspaceData>;
  loadCommercialWorkspace(): Promise<CommercialWorkspaceData>;
  searchWorkspace(query: string): Promise<WorkspaceSearchResult[]>;
  loadInvoicePage(query: InvoicePageQuery): Promise<InvoicePage>;
  loadClientPage(query: ClientPageQuery): Promise<ClientPage>;
  loadClientActivityPage(
    query: ClientActivityPageQuery,
  ): Promise<ClientActivityPage>;
  loadTaxDocumentPage(query: TaxDocumentPageQuery): Promise<TaxDocumentPage>;
  subscribeToWorkspaceChanges?(
    organizationId: string,
    onChange: (table?: string) => void,
  ): () => void;
}

export interface CreateInvoiceServerCommand {
  commandId: string;
  number: string;
  clientId: string;
  issuedAt: string;
  dueAt: string;
  amount: number;
  currency: CurrencyCode;
}

export interface RegisterPaymentServerCommand {
  commandId: string;
  invoiceId: string;
  amount: number;
  currency: CurrencyCode;
  method: PaymentMethod;
  reference?: string;
}

export interface RegisterBulkPaymentServerCommand {
  commandId: string;
  payments: Array<Pick<RegisterPaymentServerCommand, "invoiceId" | "amount" | "currency">>;
  method: PaymentMethod;
  reference?: string;
}

export interface RegisterPromiseServerCommand {
  commandId: string;
  invoiceId: string;
  promisedFor: string;
  promisedAmount: number;
  currency: CurrencyCode;
  note?: string;
}

export interface RecordEvaluationServerCommand {
  commandId: string;
  evaluation: Omit<CreditEvaluation, "id" | "createdAt">;
}

export interface CreditEvaluationDecision {
  evaluationId: string;
  clientId: string;
  requestedAmount: number;
  availableCredit: number;
  currency: CurrencyCode;
  risk: RiskLevel;
  decision: CreditEvaluation["decision"];
  rationale: string;
}

export interface ImportInvoicesServerCommand {
  commandId: string;
  currency: CurrencyCode;
  invoices: Invoice[];
}

export interface EnqueuePortfolioImportServerCommand
  extends ImportInvoicesServerCommand {
  fileName: string;
}

export interface PortfolioImportEnqueueResult {
  jobId: string;
  status: "queued" | "processing" | "completed" | "failed" | "cancelled";
  duplicate: boolean;
}

export interface EnqueueTaxSyncServerCommand {
  commandId: string;
  dateFrom: string;
  dateTo: string;
}

export interface TaxSyncResult {
  jobId: string;
  status: "queued" | "processing" | "completed" | "failed";
  duplicate: boolean;
}

export interface ReviewTaxDocumentServerCommand {
  commandId: string;
  stagedDocumentId: string;
  decision: "import" | "reject";
  rejectionReason?: string;
}

export interface TaxDocumentReviewResult {
  stagedDocumentId: string;
  status: "imported" | "rejected";
  invoiceId?: string;
}

export interface EnqueueBankSyncServerCommand {
  commandId: string;
  dateFrom: string;
  dateTo: string;
}

export interface BankSyncResult {
  jobId: string;
  status: "queued" | "processing" | "completed" | "failed";
  duplicate: boolean;
}

export interface ReviewBankMovementServerCommand {
  commandId: string;
  movementId: string;
  decision: "reconcile" | "ignore";
  invoiceId?: string;
  ignoredReason?: string;
}

export interface BankMovementReviewResult {
  movementId: string;
  status: "reconciled" | "ignored";
  invoiceId?: string;
  paymentId?: string;
  remainingBalance?: number;
}

export interface CompleteCollectionTaskCommand {
  commandId: string;
  taskId: string;
  outcome?: string;
}

export interface CreateInvoiceDisputeCommand {
  commandId: string;
  invoiceId: string;
  reason: string;
  category?: InvoiceDispute["category"];
  disputedAmount?: number;
  dueAt?: string;
}

export interface UpdateInvoiceDisputeCommand {
  commandId: string;
  disputeId: string;
  status: InvoiceDispute["status"];
  resolution?: string;
}

export interface SaveCollectionRuleCommand {
  commandId: string;
  ruleId?: string;
  name: string;
  offsetDays: number;
  channel: CollectionRule["channel"];
  templateName?: string;
  active: boolean;
  requireHumanApproval: boolean;
}

export interface SaveClientCommand {
  commandId: string;
  clientId?: string;
  name: string;
  taxId?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  creditLimit: number;
  currency: CurrencyCode;
  doNotContact: boolean;
}

export interface ArchiveClientCommand {
  commandId: string;
  clientId: string;
}

export interface RecordWhatsappConsentCommand {
  commandId: string;
  clientId: string;
  granted: boolean;
  source: "web_form" | "written" | "verbal_recorded" | "imported";
  evidenceRef: string;
}

export interface InviteMemberCommand {
  commandId: string;
  email: string;
  role: Exclude<TeamMember["role"], "owner">;
}

export interface UpdateMemberRoleCommand {
  commandId: string;
  memberId: string;
  role: Exclude<TeamMember["role"], "owner">;
}

export interface SendWhatsappMessageCommand {
  commandId: string;
  clientId: string;
  invoiceId?: string;
  templateName: string;
  language: string;
}

export interface CreatePortalLinkCommand {
  clientId: string;
  expiresInHours: number;
}

export interface CancelInvoiceCommand {
  commandId: string;
  invoiceId: string;
  reason: string;
}

export interface CreatePrivacyRequestCommand {
  commandId: string;
  requestType:
    | "access"
    | "correction"
    | "deletion"
    | "opposition"
    | "portability"
    | "export";
  clientId: string;
  note?: string;
}

export interface CreatePrivacyIncidentCommand {
  detectedAt: string;
  summary: string;
}

export interface PrivacyRequestItem {
  id: string;
  type: CreatePrivacyRequestCommand["requestType"];
  status: "open" | "reviewing" | "completed" | "rejected";
  dueAt: string;
  createdAt: string;
  clientId: string;
  clientName: string;
  identityVerifiedAt?: string;
  responseNote?: string;
}

export interface PrivacyIncidentItem {
  id: string;
  summary: string;
  status: "investigating" | "contained" | "reported" | "closed";
  detectedAt: string;
  notificationDueAt: string;
  reportedToAnpdAt?: string;
  notifiedSubjectsAt?: string;
}

export interface PrivacyWorkQueue {
  requests: PrivacyRequestItem[];
  incidents: PrivacyIncidentItem[];
}

export interface InvoiceCommandGateway {
  createInvoice(command: CreateInvoiceServerCommand): Promise<void>;
  importInvoices(command: ImportInvoicesServerCommand): Promise<void>;
  enqueuePortfolioImport(
    command: EnqueuePortfolioImportServerCommand,
  ): Promise<PortfolioImportEnqueueResult>;
  cancelInvoice(command: CancelInvoiceCommand): Promise<void>;
}

export interface PaymentCommandGateway {
  registerPayment(command: RegisterPaymentServerCommand): Promise<void>;
  registerBulkPayment(command: RegisterBulkPaymentServerCommand): Promise<void>;
}

export interface CollectionCommandGateway {
  registerPromise(command: RegisterPromiseServerCommand): Promise<void>;
  completeCollectionTask(
    command: CompleteCollectionTaskCommand,
  ): Promise<void>;
  createInvoiceDispute(
    command: CreateInvoiceDisputeCommand,
  ): Promise<void>;
  updateInvoiceDispute(
    command: UpdateInvoiceDisputeCommand,
  ): Promise<void>;
  saveCollectionRule(command: SaveCollectionRuleCommand): Promise<void>;
}

export interface CreditCommandGateway {
  recordEvaluation(
    command: RecordEvaluationServerCommand,
  ): Promise<CreditEvaluationDecision>;
}

export interface TaxCommandGateway {
  enqueueTaxSync(
    command: EnqueueTaxSyncServerCommand,
  ): Promise<TaxSyncResult>;
  reviewTaxDocument(
    command: ReviewTaxDocumentServerCommand,
  ): Promise<TaxDocumentReviewResult>;
}

export interface BankCommandGateway {
  enqueueBankSync(
    command: EnqueueBankSyncServerCommand,
  ): Promise<BankSyncResult>;
  reviewBankMovement(
    command: ReviewBankMovementServerCommand,
  ): Promise<BankMovementReviewResult>;
}

export interface ClientCommandGateway {
  saveClient(command: SaveClientCommand): Promise<void>;
  archiveClient(command: ArchiveClientCommand): Promise<void>;
  recordWhatsappConsent(command: RecordWhatsappConsentCommand): Promise<void>;
  assignClientSalesperson(
    command: AssignClientSalespersonCommand,
  ): Promise<void>;
}

export interface SalesOrderCommandGateway {
  createSalesOrder(command: CreateSalesOrderCommand): Promise<void>;
  reviewSalesOrder(command: ReviewSalesOrderCommand): Promise<void>;
  transitionSalesOrder(command: TransitionSalesOrderCommand): Promise<void>;
}

export interface TeamCommandGateway {
  inviteMember(command: InviteMemberCommand): Promise<void>;
  updateMemberRole(command: UpdateMemberRoleCommand): Promise<void>;
}

export interface MessagingCommandGateway {
  sendWhatsappMessage(command: SendWhatsappMessageCommand): Promise<void>;
  saveMessageTemplateDraft(
    name: string,
    language: string,
    category: string,
    body: string,
    commandId: string,
  ): Promise<void>;
  submitMessageTemplate(templateId: string, commandId: string): Promise<void>;
  setNotificationState(
    notificationId: string,
    action: "read" | "dismiss" | "snooze" | "restore",
    snoozedUntil?: string,
  ): Promise<void>;
  cancelPortfolioImport(jobId: string, reason: string): Promise<void>;
}

export interface PortalCommandGateway {
  createPortalLink(command: CreatePortalLinkCommand): Promise<string>;
  requestSecureDocument(
    clientId: string,
    invoiceId: string | undefined,
    kind: "invoice" | "statement" | "privacy_export",
    commandId: string,
  ): Promise<void>;
  downloadSecureDocument(documentId: string): Promise<SecureDocumentDownload>;
}

export interface PrivacyCommandGateway {
  createPrivacyRequest(command: CreatePrivacyRequestCommand): Promise<void>;
  createPrivacyIncident(command: CreatePrivacyIncidentCommand): Promise<void>;
  loadPrivacyWorkQueue(): Promise<PrivacyWorkQueue>;
  updatePrivacyRequest(
    requestId: string,
    action: "verify_identity" | "start_review" | "complete" | "reject" | "extend",
    note?: string,
    artifactPath?: string,
  ): Promise<void>;
  updatePrivacyIncident(
    incidentId: string,
    action: "contain" | "report" | "notify_subjects" | "close",
    details: Record<string, unknown>,
  ): Promise<void>;
}

export type CoreWorkspaceCommandGateway =
  & InvoiceCommandGateway
  & PaymentCommandGateway
  & CollectionCommandGateway
  & CreditCommandGateway
  & TaxCommandGateway
  & BankCommandGateway;

export type ExtendedWorkspaceCommandGateway =
  & InvoiceCommandGateway
  & ClientCommandGateway
  & SalesOrderCommandGateway
  & TeamCommandGateway
  & MessagingCommandGateway
  & PortalCommandGateway
  & PrivacyCommandGateway;

export interface WorkspaceCommandGateway
  extends
    InvoiceCommandGateway,
    PaymentCommandGateway,
    CollectionCommandGateway,
    CreditCommandGateway,
    TaxCommandGateway,
    BankCommandGateway,
    ClientCommandGateway,
    SalesOrderCommandGateway,
    TeamCommandGateway,
    MessagingCommandGateway,
    PortalCommandGateway,
    PrivacyCommandGateway,
    FinancialControlGateway, OperationalPlatformGateway {}
