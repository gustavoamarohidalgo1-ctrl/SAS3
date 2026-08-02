import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { SupabaseWorkspaceCommandGateway } from "./SupabaseWorkspaceCommandGateway";

describe("SupabaseWorkspaceCommandGateway", () => {
  it("envía cada mutación al RPC autoritativo correspondiente", async () => {
    const rpc = vi.fn((name: string) =>
      Promise.resolve({
        data:
          name === "record_credit_evaluation"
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

    expect(rpc.mock.calls.map(([name]) => name)).toEqual([
      "create_invoice",
      "register_payment",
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
    ]);
    expect(rpc).toHaveBeenCalledWith("record_credit_evaluation", {
      client_id: "client-1",
      requested_amount: 1000,
      currency: "PEN",
      idempotency_key: "evaluation-command",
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
