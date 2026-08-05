import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CreateInvoiceServerCommand, EnqueueTaxSyncServerCommand,
  ImportInvoicesServerCommand, RecordEvaluationServerCommand,
  CreditEvaluationDecision, RegisterPaymentServerCommand,
  RegisterBulkPaymentServerCommand, RegisterPromiseServerCommand,
  ReviewTaxDocumentServerCommand, WorkspaceCommandGateway,
  TaxDocumentReviewResult, TaxSyncResult,
  EnqueueBankSyncServerCommand, BankSyncResult,
  ReviewBankMovementServerCommand, BankMovementReviewResult,
  CompleteCollectionTaskCommand, CreateInvoiceDisputeCommand,
  SaveCollectionRuleCommand, SaveClientCommand,
  ArchiveClientCommand, InviteMemberCommand,
  UpdateMemberRoleCommand,
  SendWhatsappMessageCommand,
  CreatePortalLinkCommand,
  CancelInvoiceCommand,
  CreatePrivacyRequestCommand,
  CreatePrivacyIncidentCommand,
  UpdateInvoiceDisputeCommand,
  RecordWhatsappConsentCommand,
  CreateSalesOrderCommand,
  ReviewSalesOrderCommand,
  AssignClientSalespersonCommand,
  EnqueuePortfolioImportServerCommand,
  PortfolioImportEnqueueResult,
  TransitionSalesOrderCommand,
  SecureDocumentDownload,
} from "../../domain/contracts/WorkspaceGateway";
import { mapPrivacyWorkQueue } from "./SupabasePrivacyMapper";
import { SupabaseCommercialCommandGateway } from "./SupabaseCommercialCommandGateway";
import { throwIfSupabaseError } from "./publicSupabaseError";
import { registerSupabaseBulkPayment } from "./registerSupabaseBulkPayment";
import { SupabaseFinancialControlGateway } from "./SupabaseFinancialControlGateway";
import { attachOperationalPlatformGateway } from "./attachOperationalPlatformGateway";
import type { OperationalPlatformGateway } from "../../domain/contracts/OperationalPlatform";
type PlatformMethod<K extends keyof OperationalPlatformGateway> = NonNullable<OperationalPlatformGateway[K]>;
export class SupabaseWorkspaceCommandGateway implements WorkspaceCommandGateway {
  private readonly commercial: SupabaseCommercialCommandGateway; private readonly financial: SupabaseFinancialControlGateway;
  declare loadOperationalImprovementConsole: PlatformMethod<"loadOperationalImprovementConsole">; declare saveWorkspaceView: PlatformMethod<"saveWorkspaceView">; declare createOperationalWorkItem: PlatformMethod<"createOperationalWorkItem">; declare completeOperationalWorkItem: PlatformMethod<"completeOperationalWorkItem">;
  declare requestCollectionStrategyBacktest: PlatformMethod<"requestCollectionStrategyBacktest">; declare createCollectionStrategyExperiment: PlatformMethod<"createCollectionStrategyExperiment">; declare registerTrustedDevice: PlatformMethod<"registerTrustedDevice">; declare requestJustInTimeAccess: PlatformMethod<"requestJustInTimeAccess">;
  declare submitIntegrationApproval: PlatformMethod<"submitIntegrationApproval">; declare configureRetentionPolicy: PlatformMethod<"configureRetentionPolicy">; declare scheduleOperationalReport: PlatformMethod<"scheduleOperationalReport">; declare configureFeatureFlagLifecycle: PlatformMethod<"configureFeatureFlagLifecycle">;
  declare configureNotificationPreferences: PlatformMethod<"configureNotificationPreferences">; declare registerPushSubscriptionReference: PlatformMethod<"registerPushSubscriptionReference">; declare configureFiscalCalendar: PlatformMethod<"configureFiscalCalendar">; declare renewPresenceLease: PlatformMethod<"renewPresenceLease">; declare loadEnterpriseEvolutionConsole: PlatformMethod<"loadEnterpriseEvolutionConsole">; declare configureEnterpriseCapability: PlatformMethod<"configureEnterpriseCapability">; declare requestEnterpriseOperation: PlatformMethod<"requestEnterpriseOperation">; declare transitionBulkOperation: PlatformMethod<"transitionBulkOperation">; declare decideEnterpriseRequest: PlatformMethod<"decideEnterpriseRequest">; declare loadStrategicExpansionConsole: PlatformMethod<"loadStrategicExpansionConsole">; declare configureStrategicCapability: PlatformMethod<"configureStrategicCapability">; declare requestStrategicOperation: PlatformMethod<"requestStrategicOperation">; declare decideStrategicRequest: PlatformMethod<"decideStrategicRequest">; declare loadNextEvolutionConsole: PlatformMethod<"loadNextEvolutionConsole">; declare configureNextEvolution: PlatformMethod<"configureNextEvolution">; declare requestNextEvolution: PlatformMethod<"requestNextEvolution">; declare decideNextEvolution: PlatformMethod<"decideNextEvolution">;
  constructor(private readonly client: SupabaseClient) {
    this.commercial = new SupabaseCommercialCommandGateway(client); this.financial = new SupabaseFinancialControlGateway(client);
    attachOperationalPlatformGateway(this, client);
  }
  loadFinancialApprovalQueue = () => this.financial.loadFinancialApprovalQueue();
  requestFinancialApproval: WorkspaceCommandGateway["requestFinancialApproval"] = (request) => this.financial.requestFinancialApproval(request);
  decideFinancialApproval: WorkspaceCommandGateway["decideFinancialApproval"] = (id, decision, rationale) => this.financial.decideFinancialApproval(id, decision, rationale);
  requestPaymentRefund: WorkspaceCommandGateway["requestPaymentRefund"] = (paymentId, amount, reason) => this.financial.requestPaymentRefund(paymentId, amount, reason);
  submitCollectionRuleVersion: WorkspaceCommandGateway["submitCollectionRuleVersion"] = (request) => this.financial.submitCollectionRuleVersion(request);
  loadCollectionRuleVersionQueue = () => this.financial.loadCollectionRuleVersionQueue();
  decideCollectionRuleVersion: WorkspaceCommandGateway["decideCollectionRuleVersion"] = (id, decision, rationale) => this.financial.decideCollectionRuleVersion(id, decision, rationale);
  detectPaymentReconciliationExceptions = () => this.financial.detectPaymentReconciliationExceptions();
  loadFinancialOperationsConsole = () => this.financial.loadFinancialOperationsConsole();
  closeAccountingPeriod: WorkspaceCommandGateway["closeAccountingPeriod"] = (id, reason) => this.financial.closeAccountingPeriod(id, reason);
  reconcilePaymentSettlement: WorkspaceCommandGateway["reconcilePaymentSettlement"] = (id) => this.financial.reconcilePaymentSettlement(id);
  requestFinancialExport: WorkspaceCommandGateway["requestFinancialExport"] = (id, erp) => this.financial.requestFinancialExport(id, erp);
  requestFinancialEvidenceExport: WorkspaceCommandGateway["requestFinancialEvidenceExport"] = (id) => this.financial.requestFinancialEvidenceExport(id);
  explainFinancialBlock: WorkspaceCommandGateway["explainFinancialBlock"] = (operation, amount, currency) => this.financial.explainFinancialBlock(operation, amount, currency);
  requestFinancialArchive: WorkspaceCommandGateway["requestFinancialArchive"] = (from, to, reason) => this.financial.requestFinancialArchive(from, to, reason);
  async createInvoice(command: CreateInvoiceServerCommand): Promise<void> {
    const { error } = await this.client.rpc("create_invoice", {
      client_id: command.clientId,
      number: command.number,
      issued_at: command.issuedAt,
      due_at: command.dueAt,
      currency: command.currency,
      amount: command.amount,
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }
  async registerPayment(command: RegisterPaymentServerCommand): Promise<void> {
    const { error } = await this.client.rpc("register_payment", {
      invoice_id: command.invoiceId,
      amount: command.amount,
      currency: command.currency,
      method: command.method,
      reference: command.reference ?? null,
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }
  async registerBulkPayment(command: RegisterBulkPaymentServerCommand): Promise<void> {
    await registerSupabaseBulkPayment(this.client, command);
  }
  async registerPromise(command: RegisterPromiseServerCommand): Promise<void> {
    const { error } = await this.client.rpc("register_payment_promise", {
      invoice_id: command.invoiceId,
      promised_for: command.promisedFor,
      promised_amount: command.promisedAmount,
      currency: command.currency,
      note: command.note ?? null,
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }
  async recordEvaluation(
    command: RecordEvaluationServerCommand,
  ): Promise<CreditEvaluationDecision> {
    const { evaluation } = command;
    const { data, error } = await this.client.rpc("record_credit_evaluation", {
      client_id: evaluation.clientId,
      requested_amount: evaluation.requestedAmount,
      currency: evaluation.currency,
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
    const result = data as {
      evaluationId: string;
      clientId: string;
      requestedAmount: number;
      availableCredit: number;
      currency: CreditEvaluationDecision["currency"];
      risk: CreditEvaluationDecision["risk"];
      decision: CreditEvaluationDecision["decision"];
      rationale: string;
    };
    return {
      evaluationId: result.evaluationId,
      clientId: result.clientId,
      requestedAmount: Number(result.requestedAmount),
      availableCredit: Number(result.availableCredit),
      currency: result.currency,
      risk: result.risk,
      decision: result.decision,
      rationale: result.rationale,
    };
  }
  async importInvoices(command: ImportInvoicesServerCommand): Promise<void> {
    const { error } = await this.client.rpc("import_invoices", {
      invoices: command.invoices.map((invoice) => ({
        clientId: invoice.clientId,
        number: invoice.number,
        issuedAt: invoice.issuedAt,
        dueAt: invoice.dueAt,
        amount: invoice.amount,
      })),
      currency: command.currency,
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }
  async enqueuePortfolioImport(
    command: EnqueuePortfolioImportServerCommand,
  ): Promise<PortfolioImportEnqueueResult> {
    const { data, error } = await this.client.rpc("enqueue_portfolio_import", {
      invoices: command.invoices.map((invoice) => ({
        clientId: invoice.clientId,
        number: invoice.number,
        issuedAt: invoice.issuedAt,
        dueAt: invoice.dueAt,
        amount: invoice.amount,
      })),
      currency: command.currency,
      file_name: command.fileName,
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error, "No se pudo poner la importación en cola.");
    return data as PortfolioImportEnqueueResult;
  }
  async enqueueTaxSync(
    command: EnqueueTaxSyncServerCommand,
  ): Promise<TaxSyncResult> {
    const { data, error } = await this.client.rpc("enqueue_tax_sync", {
      date_from: command.dateFrom,
      date_to: command.dateTo,
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
    const result = data as {
      jobId: string;
      status: TaxSyncResult["status"];
      duplicate: boolean;
    };
    return {
      jobId: result.jobId,
      status: result.status,
      duplicate: result.duplicate,
    };
  }
  async reviewTaxDocument(
    command: ReviewTaxDocumentServerCommand,
  ): Promise<TaxDocumentReviewResult> {
    const { data, error } = await this.client.rpc("review_tax_document", {
      staged_document_id: command.stagedDocumentId,
      decision: command.decision,
      idempotency_key: command.commandId,
      rejection_reason: command.rejectionReason ?? null,
    });
    throwIfSupabaseError(error);
    const result = data as {
      stagedDocumentId: string;
      status: TaxDocumentReviewResult["status"];
      invoiceId?: string;
    };
    return {
      stagedDocumentId: result.stagedDocumentId,
      status: result.status,
      invoiceId: result.invoiceId,
    };
  }
  async enqueueBankSync(
    command: EnqueueBankSyncServerCommand,
  ): Promise<BankSyncResult> {
    const { data, error } = await this.client.rpc("enqueue_bank_sync", {
      date_from: command.dateFrom,
      date_to: command.dateTo,
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
    const result = data as {
      jobId: string;
      status: BankSyncResult["status"];
      duplicate: boolean;
    };
    return {
      jobId: result.jobId,
      status: result.status,
      duplicate: result.duplicate,
    };
  }
  async reviewBankMovement(
    command: ReviewBankMovementServerCommand,
  ): Promise<BankMovementReviewResult> {
    const { data, error } = await this.client.rpc("review_bank_movement", {
      movement_id: command.movementId,
      decision: command.decision,
      invoice_id: command.invoiceId ?? null,
      idempotency_key: command.commandId,
      ignored_reason: command.ignoredReason ?? null,
    });
    throwIfSupabaseError(error);
    const result = data as {
      movementId: string;
      status: BankMovementReviewResult["status"];
      invoiceId?: string;
      paymentId?: string;
      remainingBalance?: number;
    };
    return {
      movementId: result.movementId,
      status: result.status,
      invoiceId: result.invoiceId,
      paymentId: result.paymentId,
      remainingBalance:
        result.remainingBalance === undefined
          ? undefined
          : Number(result.remainingBalance),
    };
  }

  async completeCollectionTask(
    command: CompleteCollectionTaskCommand,
  ): Promise<void> {
    const { error } = await this.client.rpc("execute_operational_command", {
      command_type: "complete_collection_task",
      requested_payload: {
        taskId: command.taskId,
        outcome: command.outcome ?? null,
      },
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async createInvoiceDispute(
    command: CreateInvoiceDisputeCommand,
  ): Promise<void> {
    const { error } = await this.client.rpc("execute_operational_command", {
      command_type: "create_invoice_dispute",
      requested_payload: {
        invoiceId: command.invoiceId,
        reason: command.reason,
        category: command.category ?? "other",
        disputedAmount: command.disputedAmount ?? null,
        dueAt: command.dueAt ?? null,
      },
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async updateInvoiceDispute(
    command: UpdateInvoiceDisputeCommand,
  ): Promise<void> {
    const { error } = await this.client.rpc("execute_operational_command", {
      command_type: "update_invoice_dispute",
      requested_payload: {
        disputeId: command.disputeId,
        status: command.status,
        resolution: command.resolution ?? null,
      },
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async saveCollectionRule(command: SaveCollectionRuleCommand): Promise<void> {
    const { error } = await this.client.rpc("execute_operational_command", {
      command_type: "save_collection_rule",
      requested_payload: {
        ruleId: command.ruleId ?? null,
        name: command.name,
        offsetDays: command.offsetDays,
        channel: command.channel,
        templateName: command.templateName ?? null,
        active: command.active,
        requireHumanApproval: command.requireHumanApproval,
      },
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async saveClient(command: SaveClientCommand): Promise<void> {
    const { error } = await this.client.rpc("execute_client_command", {
      command_type: "save_client",
      requested_payload: {
        clientId: command.clientId ?? null,
        name: command.name,
        taxId: command.taxId ?? null,
        contactName: command.contactName ?? null,
        phone: command.phone ?? null,
        email: command.email ?? null,
        creditLimit: command.creditLimit,
        currency: command.currency,
        doNotContact: command.doNotContact,
      },
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async archiveClient(command: ArchiveClientCommand): Promise<void> {
    const { error } = await this.client.rpc("execute_client_command", {
      command_type: "archive_client",
      requested_payload: { clientId: command.clientId },
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async recordWhatsappConsent(
    command: RecordWhatsappConsentCommand,
  ): Promise<void> {
    const { error } = await this.client.rpc("record_whatsapp_consent", {
      requested_client_id: command.clientId,
      granted: command.granted,
      consent_source: command.source,
      evidence_ref: command.evidenceRef,
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async createSalesOrder(command: CreateSalesOrderCommand): Promise<void> {
    await this.commercial.createSalesOrder(command);
  }

  async reviewSalesOrder(command: ReviewSalesOrderCommand): Promise<void> {
    await this.commercial.reviewSalesOrder(command);
  }

  async transitionSalesOrder(
    command: TransitionSalesOrderCommand,
  ): Promise<void> {
    await this.commercial.transitionSalesOrder(command);
  }

  async assignClientSalesperson(
    command: AssignClientSalespersonCommand,
  ): Promise<void> {
    await this.commercial.assignClientSalesperson(command);
  }

  async inviteMember(command: InviteMemberCommand): Promise<void> {
    const { error } = await this.client.functions.invoke("invite-team-member", {
      body: {
        email: command.email,
        role: command.role,
        commandId: command.commandId,
      },
    });
    throwIfSupabaseError(error);
  }

  async updateMemberRole(command: UpdateMemberRoleCommand): Promise<void> {
    const { error } = await this.client.rpc("execute_team_command", {
      command_type: "update_member_role",
      requested_payload: {
        memberId: command.memberId,
        role: command.role,
      },
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async sendWhatsappMessage(command: SendWhatsappMessageCommand): Promise<void> {
    const { error } = await this.client.rpc("enqueue_whatsapp_message", {
      client_id: command.clientId,
      invoice_id: command.invoiceId ?? null,
      template_name: command.templateName,
      template_language: command.language,
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async saveMessageTemplateDraft(
    name: string,
    language: string,
    category: string,
    body: string,
    commandId: string,
  ): Promise<void> {
    await this.commercial.saveMessageTemplateDraft(
      name,
      language,
      category,
      body,
      commandId,
    );
  }

  async submitMessageTemplate(
    templateId: string,
    commandId: string,
  ): Promise<void> {
    await this.commercial.submitMessageTemplate(templateId, commandId);
  }

  async setNotificationState(
    notificationId: string,
    action: "read" | "dismiss" | "snooze" | "restore",
    snoozedUntil?: string,
  ): Promise<void> {
    await this.commercial.setNotificationState(
      notificationId,
      action,
      snoozedUntil,
    );
  }

  async cancelPortfolioImport(jobId: string, reason: string): Promise<void> {
    await this.commercial.cancelPortfolioImport(jobId, reason);
  }

  async createPortalLink(command: CreatePortalLinkCommand): Promise<string> {
    const { data, error } = await this.client.rpc("create_payment_link", {
      client_id: command.clientId,
      expires_in_hours: command.expiresInHours,
    });
    throwIfSupabaseError(error);
    const token = (data as { token?: unknown } | null)?.token;
    if (typeof token !== "string") {
      throw new Error("El servidor no devolvió un enlace válido.");
    }
    return token;
  }

  async requestSecureDocument(
    clientId: string,
    invoiceId: string | undefined,
    kind: "invoice" | "statement" | "privacy_export",
    commandId: string,
  ): Promise<void> {
    await this.commercial.requestSecureDocument(
      clientId,
      invoiceId,
      kind,
      commandId,
    );
  }

  async downloadSecureDocument(
    documentId: string,
  ): Promise<SecureDocumentDownload> {
    return this.commercial.downloadSecureDocument(documentId);
  }

  async cancelInvoice(command: CancelInvoiceCommand): Promise<void> {
    const { error } = await this.client.rpc("cancel_invoice", {
      invoice_id: command.invoiceId,
      reason: command.reason,
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async createPrivacyRequest(
    command: CreatePrivacyRequestCommand,
  ): Promise<void> {
    const { error } = await this.client.rpc("create_subject_privacy_request", {
      request_type: command.requestType,
      subject_client_id: command.clientId,
      request_note: command.note ?? null,
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async createPrivacyIncident(
    command: CreatePrivacyIncidentCommand,
  ): Promise<void> {
    const { error } = await this.client.rpc("create_privacy_incident", {
      detected_at: command.detectedAt,
      summary: command.summary,
    });
    throwIfSupabaseError(error);
  }

  async loadPrivacyWorkQueue() {
    const { data, error } = await this.client.rpc("privacy_work_queue");
    throwIfSupabaseError(error, "No se pudo consultar la cola de privacidad.");
    return mapPrivacyWorkQueue(data);
  }

  async updatePrivacyRequest(
    requestId: string,
    action: "verify_identity" | "start_review" | "complete" | "reject" | "extend",
    note?: string,
    artifactPath?: string,
  ) {
    const { error } = await this.client.rpc("update_privacy_request", {
      request_id: requestId,
      requested_action: action,
      action_note: note ?? null,
      artifact_path: artifactPath ?? null,
    });
    throwIfSupabaseError(error);
  }

  async updatePrivacyIncident(
    incidentId: string,
    action: "contain" | "report" | "notify_subjects" | "close",
    details: Record<string, unknown>,
  ) {
    const { error } = await this.client.rpc("update_privacy_incident", {
      incident_id: incidentId,
      requested_action: action,
      details,
    });
    throwIfSupabaseError(error);
  }
}
