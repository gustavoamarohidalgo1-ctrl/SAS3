import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { SupabaseWorkspaceCommandGateway } from "./SupabaseWorkspaceCommandGateway";

describe("SupabaseWorkspaceCommandGateway", () => {
  it("envía cada mutación al RPC autoritativo correspondiente", async () => {
    const rpc = vi.fn((name: string) =>
      Promise.resolve({
        data: name === "financial_approval_queue" || name === "collection_rule_version_queue"
          ? []
          : name === "detect_payment_reconciliation_exceptions"
            ? { detected: 2 }
          : name === "record_credit_evaluation"
            ? {
                evaluationId: "evaluation-1",
                clientId: "client-1",
                requestedAmount: 1000,
                availableCredit: 3700,
                currency: "PEN",
                risk: "healthy",
                decision: "approved",
                rationale: "Cuenta saludable y crédito suficiente.",
              }
            : {},
        error: null,
      }),
    );
    const gateway = new SupabaseWorkspaceCommandGateway({
      rpc,
      functions: {
        invoke: vi.fn().mockResolvedValue({
          data: {
            url: "https://example.test/document",
            fileName: "document.pdf",
            checksumSha256: "a".repeat(64),
            expiresAt: "2026-08-01T00:00:00Z",
          },
          error: null,
        }),
      },
    } as unknown as SupabaseClient);

    await gateway.createInvoice({
      commandId: "invoice-command",
      clientId: "client-1",
      number: "F001-1",
      issuedAt: "2026-07-27",
      dueAt: "2026-08-27",
      currency: "PEN",
      amount: 500,
    });
    await gateway.registerPayment({
      commandId: "payment-command",
      invoiceId: "invoice-1",
      amount: 200,
      currency: "PEN",
      method: "transfer",
    });
    await gateway.registerBulkPayment({
      commandId: "bulk-payment-command",
      payments: [{
        invoiceId: "invoice-1", amount: 300, currency: "PEN",
      }],
      method: "transfer",
      reference: "LOTE-1",
    });
    await gateway.registerPromise({
      commandId: "promise-command",
      invoiceId: "invoice-1",
      promisedFor: "2026-08-01",
      promisedAmount: 300,
      currency: "PEN",
    });
    const decision = await gateway.recordEvaluation({
      commandId: "evaluation-command",
      evaluation: {
        clientId: "client-1",
        requestedAmount: 1000,
        availableCredit: 3000,
        currency: "PEN",
        decision: "approved",
        rationale: "Crédito suficiente.",
      },
    });
    expect(decision).toEqual({
      evaluationId: "evaluation-1",
      clientId: "client-1",
      requestedAmount: 1000,
      availableCredit: 3700,
      currency: "PEN",
      risk: "healthy",
      decision: "approved",
      rationale: "Cuenta saludable y crédito suficiente.",
    });
    await gateway.importInvoices({
      commandId: "import-command",
      currency: "PEN",
      invoices: [
        {
          id: "temporary-id",
          clientId: "client-1",
          number: "F001-2",
          issuedAt: "2026-07-27",
          dueAt: "2026-08-27",
          amount: 900,
          currency: "PEN",
          status: "pending",
        },
      ],
    });
    await gateway.enqueuePortfolioImport({
      commandId: "large-import-command",
      currency: "PEN",
      fileName: "cartera.csv",
      invoices: [{
        id: "temporary-id", clientId: "client-1", number: "F001-3",
        issuedAt: "2026-07-27", dueAt: "2026-08-27", amount: 900,
        currency: "PEN", status: "pending",
      }],
    });
    await gateway.enqueueTaxSync({
      commandId: "tax-command",
      dateFrom: "2026-07-01",
      dateTo: "2026-07-31",
    });
    await gateway.reviewTaxDocument({
      commandId: "tax-review-command",
      stagedDocumentId: "staged-1",
      decision: "reject",
      rejectionReason: "No corresponde a una cuenta por cobrar.",
    });
    await gateway.enqueueBankSync({
      commandId: "bank-sync-command",
      dateFrom: "2026-07-01",
      dateTo: "2026-07-31",
    });
    await gateway.reviewBankMovement({
      commandId: "bank-review-command",
      movementId: "movement-1",
      decision: "reconcile",
      invoiceId: "invoice-1",
    });
    await gateway.transitionSalesOrder({
      commandId: "transition-command",
      orderId: "order-1",
      transition: "fulfill",
      rationale: "Factura vinculada correctamente.",
      invoiceId: "invoice-1",
    });
    await gateway.submitMessageTemplate("template-1", "template-command");
    await gateway.setNotificationState("invoice:1", "snooze",
      "2026-08-01T00:00:00Z");
    await gateway.cancelPortfolioImport(
      "job-1", "Archivo incorrecto enviado por administración.",
    );
    await gateway.requestSecureDocument(
      "client-1", "invoice-1", "invoice", "document-command",
    );
    await expect(gateway.downloadSecureDocument("document-1"))
      .resolves.toMatchObject({ fileName: "document.pdf" });
    await expect(gateway.loadFinancialApprovalQueue()).resolves.toEqual([]);
    await gateway.requestFinancialApproval!({ operation: "bulk_payment", payload: {},
      amount: 200, currency: "PEN", rationale: "Revisión financiera completa",
      commandId: "approval-command" });
    await gateway.decideFinancialApproval!("approval-1", "approve", "Aprobación revisada");
    await gateway.requestPaymentRefund!("payment-1", 25, "Cobro duplicado confirmado");
    await gateway.submitCollectionRuleVersion!({ ruleId: "rule-1", configuration: {} });
    await expect(gateway.loadCollectionRuleVersionQueue()).resolves.toEqual([]);
    await gateway.decideCollectionRuleVersion!("version-1", "publish", "Versión validada");
    await expect(gateway.detectPaymentReconciliationExceptions!()).resolves.toBe(2);
    await gateway.loadFinancialOperationsConsole!();
    await gateway.closeAccountingPeriod!("period-1", "Cierre contable revisado");
    await gateway.reconcilePaymentSettlement!("settlement-1");
    await gateway.requestFinancialExport!("period-1", "download");
    await gateway.requestFinancialEvidenceExport!("period-1");
    await gateway.explainFinancialBlock!("export", 100, "PEN");
    await gateway.requestFinancialArchive!("2026-01-01T00:00:00Z",
      "2026-02-01T00:00:00Z", "Investigación financiera autorizada");
    await gateway.loadOperationalImprovementConsole!();
    await gateway.saveWorkspaceView!("Prioridades", "operations", { priority: "high" }, true);
    await gateway.createOperationalWorkItem!("manual", "manual-1", "Revisar excepción",
      "Detalle operativo", "high", "2026-08-04T00:00:00Z");
    await gateway.completeOperationalWorkItem!("work-1", "Resultado verificado", 1);
    await gateway.requestCollectionStrategyBacktest!("Estrategia", { segment: "overdue" },
      "2026-01-01", "2026-07-31");
    await gateway.createCollectionStrategyExperiment!({ name: "Experimento", hypothesis: "Mejora la recuperación temprana",
      variants: [{ key: "a", label: "Control", treatment: "actual" },
        { key: "b", label: "Tratamiento", treatment: "temprano" }], metric: "recovered_amount",
      allocationPercent: 10, startsAt: "2026-08-01T00:00:00Z", endsAt: "2026-09-01T00:00:00Z" });
    await gateway.registerTrustedDevice!("a".repeat(64), "provider-reference", "Laptop");
    await gateway.requestJustInTimeAccess!("incidents.manage", "Incidencia crítica validada", 30);
    await gateway.submitIntegrationApproval!("ERP", "erp", "sandbox", ["reports:receive"]);
    await gateway.configureRetentionPolicy!({ clients: 2555, messages: 730, audit: 2555, financial: 3650 },
      "Obligaciones contractuales y tributarias");
    await gateway.scheduleOperationalReport!("Semanal", "collections", "weekly", "download");
    await gateway.configureFeatureFlagLifecycle!("candidate", "Recuperación incremental",
      "2026-09-01T00:00:00Z");
    await gateway.configureNotificationPreferences!(["in_app"], ["overdue_invoice"],
      "20:00", "08:00", "America/Lima");
    await gateway.registerPushSubscriptionReference!("push-reference", "b".repeat(64), "Navegador");
    await gateway.configureFiscalCalendar!("Fiscal", 1, 10);
    await gateway.renewPresenceLease!("operations", "invoice", "invoice-1");
    await gateway.loadEnterpriseEvolutionConsole!();
    await gateway.configureEnterpriseCapability!("metric", { key: "recovery" });
    await gateway.requestEnterpriseOperation!("synthetic_journey", { journeyKey: "reconciliation" }, "enterprise-command");
    await gateway.transitionBulkOperation!("bulk-1", "submit");
    await gateway.decideEnterpriseRequest!("protected_export", "export-1", "approve");
    await gateway.loadStrategicExpansionConsole!();
    await gateway.configureStrategicCapability!("case", { title: "Caso" });
    await gateway.requestStrategicOperation!("policy_simulation", { policyType: "collection" }, "strategic-command");
    await gateway.decideStrategicRequest!("financial", "strategy-1", "approve");
    await gateway.loadNextEvolutionConsole!();
    await gateway.configureNextEvolution!("activation", { capabilityKey: "voice" });
    await gateway.requestNextEvolution!("forecast", { name: "Liquidity" }, "next-command");
    await gateway.decideNextEvolution!("forecast", "forecast-1", "approve");

    expect(rpc.mock.calls.map(([name]) => name)).toEqual([
      "create_invoice",
      "register_payment",
      "register_bulk_payment",
      "register_payment_promise",
      "record_credit_evaluation",
      "import_invoices",
      "enqueue_portfolio_import",
      "enqueue_tax_sync",
      "review_tax_document",
      "enqueue_bank_sync",
      "review_bank_movement",
      "transition_sales_order",
      "submit_message_template",
      "set_workspace_notification_state",
      "cancel_portfolio_import",
      "request_secure_document",
      "financial_approval_queue",
      "request_financial_approval",
      "decide_financial_approval",
      "request_payment_refund",
      "submit_collection_rule_version",
      "collection_rule_version_queue",
      "decide_collection_rule_version",
      "detect_payment_reconciliation_exceptions",
      "financial_operations_console",
      "close_accounting_period",
      "reconcile_payment_settlement",
      "request_financial_export",
      "request_financial_evidence_export",
      "explain_financial_block",
      "request_financial_archive",
      "operational_improvement_console",
      "save_workspace_view",
      "create_operational_work_item",
      "complete_operational_work_item",
      "request_collection_strategy_backtest",
      "create_collection_strategy_experiment",
      "register_trusted_device",
      "request_just_in_time_access",
      "submit_integration_approval",
      "configure_retention_policy",
      "schedule_operational_report",
      "configure_feature_flag_lifecycle",
      "configure_notification_preferences",
      "register_push_subscription_reference",
      "configure_fiscal_calendar",
      "renew_presence_lease",
      "enterprise_evolution_console",
      "configure_enterprise_capability",
      "request_enterprise_operation",
      "transition_bulk_operation",
      "decide_enterprise_request",
      "strategic_expansion_console",
      "configure_strategic_capability",
      "request_strategic_operation",
      "decide_strategic_request",
      "next_evolution_console",
      "configure_next_evolution",
      "request_next_evolution",
      "decide_next_evolution",
    ]);
    expect(rpc).toHaveBeenCalledWith("record_credit_evaluation", {
      client_id: "client-1",
      requested_amount: 1000,
      currency: "PEN",
      idempotency_key: "evaluation-command",
    });
    expect(rpc).toHaveBeenCalledWith("register_bulk_payment", {
      payment_items: [{ invoiceId: "invoice-1", amount: 300, currency: "PEN" }],
      method: "transfer",
      reference: "LOTE-1",
      idempotency_key: "bulk-payment-command",
    });
    expect(rpc).toHaveBeenCalledWith("import_invoices", {
      invoices: [
        {
          clientId: "client-1",
          number: "F001-2",
          issuedAt: "2026-07-27",
          dueAt: "2026-08-27",
          amount: 900,
        },
      ],
      currency: "PEN",
      idempotency_key: "import-command",
    });
    expect(rpc).toHaveBeenCalledWith("enqueue_tax_sync", {
      date_from: "2026-07-01",
      date_to: "2026-07-31",
      idempotency_key: "tax-command",
    });
    expect(rpc).toHaveBeenCalledWith("review_tax_document", {
      staged_document_id: "staged-1",
      decision: "reject",
      idempotency_key: "tax-review-command",
      rejection_reason: "No corresponde a una cuenta por cobrar.",
    });
    expect(rpc).toHaveBeenCalledWith("enqueue_bank_sync", {
      date_from: "2026-07-01",
      date_to: "2026-07-31",
      idempotency_key: "bank-sync-command",
    });
    expect(rpc).toHaveBeenCalledWith("review_bank_movement", {
      movement_id: "movement-1",
      decision: "reconcile",
      invoice_id: "invoice-1",
      idempotency_key: "bank-review-command",
      ignored_reason: null,
    });
  });

  it("no convierte un error interno del servidor en éxito ni lo expone", async () => {
    const error = new Error("RLS violation");
    const gateway = new SupabaseWorkspaceCommandGateway({
      rpc: vi.fn().mockResolvedValue({ data: null, error }),
    } as unknown as SupabaseClient);

    await expect(
      gateway.createInvoice({
        commandId: "invoice-command",
        clientId: "foreign-client",
        number: "F001-X",
        issuedAt: "2026-07-27",
        dueAt: "2026-08-27",
        currency: "PEN",
        amount: 500,
      }),
    ).rejects.toThrow("No se pudo completar la operación.");
  });
});
