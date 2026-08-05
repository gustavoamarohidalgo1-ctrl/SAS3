import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { SupabaseCobraClaroGateway } from "./SupabaseCobraClaroGateway";

const ok = (data: unknown) => Promise.resolve({ data, error: null });

describe("SupabaseCobraClaroGateway", () => {
  it("convierte el workspace protegido a modelos del dominio", async () => {
    const rows: Record<string, unknown> = {
      clients: [
        {
          id: "client-1",
          legal_name: "Cliente Demo",
          tax_id: "20511111111",
          contact_name: "Ana",
          phone: "999111222",
          credit_limit: "5000.00",
          credit_currency: "PEN",
          risk: "healthy",
        },
      ],
      invoices: [
        {
          id: "invoice-1",
          number: "F001-1",
          client_id: "client-1",
          issued_at: "2026-07-01",
          due_at: "2026-07-31",
          original_amount: "1000.00",
          outstanding_amount: "600.00",
          currency: "PEN",
          status: "pending",
        },
      ],
      payments: [],
      payment_promises: [],
      credit_evaluations: [],
      tax_documents_staging: [
        {
          id: "staged-1",
          provider_key: "tax-pe-v1",
          external_id: "provider-document-1",
          client_tax_id: "20511111111",
          number: "F001-99",
          issued_at: "2026-07-01",
          due_at: "2026-07-31",
          currency: "PEN",
          amount: "123.45",
          status: "pending",
          imported_invoice_id: null,
          reviewed_at: null,
          rejection_reason: null,
          created_at: "2026-07-27T12:00:00Z",
        },
      ],
      bank_movements: [
        {
          id: "movement-1",
          provider_key: "bank-open-finance-v1",
          external_id: "bank-external-1",
          occurred_at: "2026-07-27T15:00:00Z",
          amount: "600.00",
          currency: "PEN",
          direction: "credit",
          reference: "Pago F001-1",
          status: "pending",
          matched_invoice_id: null,
          reconciled_payment_id: null,
          reviewed_at: null,
          reconciled_at: null,
          ignored_reason: null,
          created_at: "2026-07-27T15:01:00Z",
        },
      ],
      collection_tasks: [],
      invoice_disputes: [],
      collection_rules: [],
      message_events: [],
      whatsapp_connections: [],
    };

    const from = vi.fn((table: string) => {
      const result = ok(rows[table]);
      const builder: Record<string, unknown> = {};
      for (const method of [
        "select",
        "order",
        "eq",
        "neq",
        "is",
        "in",
        "limit",
      ]) {
        builder[method] = () => builder;
      }
      builder.single = () => result;
      builder.then = result.then.bind(result);
      return builder;
    });
    const clientPayload = {
      id: "client-1",
      name: "Cliente Demo",
      taxId: "20511111111",
      contactName: "Ana",
      phone: "999111222",
      creditLimit: "5000.00",
      creditCurrency: "PEN",
      risk: "healthy",
    };
    const rpc = vi.fn((name: string) => {
      if (name === "search_invoice_page") {
        return ok({
            items: [
              {
                id: "invoice-page-1",
                number: "F001-500",
                clientId: "client-1",
                issuedAt: "2026-07-01",
                dueAt: "2026-08-31",
                amount: "250.00",
                outstandingAmount: "250.00",
                currency: "PEN",
                status: "pending",
                client: clientPayload,
              },
            ],
            totalCount: 51,
            hasMore: true,
            nextCursor: {
              dueAt: "2026-08-31",
              id: "invoice-page-1",
            },
          });
      }
      if (name === "search_client_page") {
        return ok({
          items: [
            {
              client: clientPayload,
              outstandingAmount: "600.00",
              availableCredit: "4400.00",
              openInvoiceCount: 1,
              overdueInvoiceCount: 0,
              worstDelayDays: 0,
              risk: "healthy",
            },
          ],
          hasMore: false,
          nextCursor: null,
        });
      }
      if (name === "workspace_client_window_v2") {
        return ok({ items: [clientPayload] });
      }
      if (name === "client_contact_details") {
        return ok([
          {
            id: "client-1",
            email: "ana@example.test",
            doNotContact: false,
            whatsappOptInAt: null,
          },
        ]);
      }
      if (name === "client_risk_summary") {
        return ok({
          totalClients: 1,
          healthyClients: 1,
          watchClients: 0,
          criticalClients: 0,
          computedAt: "2026-07-27T12:00:00Z",
        });
      }
      if (name === "weekly_value_report") {
        return ok({
          currency: "PEN",
          windowStart: "2026-07-21",
          windowEnd: "2026-07-27",
          recoveredAmount: "400.00",
          paidInvoiceCount: 1,
          keptPromises: 2,
          brokenPromises: 1,
          promiseReliability: 67,
          completedTasks: 3,
        });
      }
      if (name === "commercial_workspace_v2") {
        return ok({
          orders: [],
          notifications: [],
          documents: [],
          audit: [],
          importJobs: [],
          templateDrafts: [],
        });
      }
      if (name === "workspace_operational_health") {
        return ok({
          computedAt: "2026-07-27T12:00:00Z",
          outboxPending: 2,
          outboxOldestSeconds: 60,
          messagesQueued: 1,
          pendingApprovals: 3,
          recentProviderFailures: 0,
          documentsPending: 4,
          recentDocumentFailures: 0,
          openReconciliationExceptions: 0,
          deadLetters: 0,
        });
      }
      return ok({
        currency: "PEN",
        openInvoiceCount: 1,
        portfolio: "600.00",
        overdueInvoiceCount: 0,
        overdueAmount: "0.00",
        recovered: "400.00",
        recoveredThisMonth: "150.00",
        activePromiseCount: 0,
        activePromiseAmount: "0.00",
        averageCollectionDays: 14,
        computedAt: "2026-07-27T12:00:00Z",
      });
    });
    const gateway = new SupabaseCobraClaroGateway({
      from,
      rpc,
    } as unknown as SupabaseClient);

    const workspace = await gateway.loadWorkspace();
    expect(workspace.clients[0]).toMatchObject({
      id: "client-1",
      name: "Cliente Demo",
      creditLimit: 5000,
      creditCurrency: "PEN",
    });
    expect(workspace.snapshot.invoices[0]).toMatchObject({
      id: "invoice-1",
      amount: 1000,
      outstandingAmount: 600,
      currency: "PEN",
    });
    expect(workspace.portfolioSummary).toMatchObject({
      currency: "PEN",
      openInvoiceCount: 1,
      portfolio: 600,
      recovered: 400,
      recoveredThisMonth: 150,
      averageCollectionDays: 14,
    });
    expect(workspace.portfolioWindow.openTruncated).toBe(false);
    expect(workspace.weeklyValueReport).toMatchObject({
      recoveredAmount: 400,
      paidInvoiceCount: 1,
      promiseReliability: 67,
      completedTasks: 3,
    });
    expect(workspace.clientRiskSummary).toEqual({
      totalClients: 1,
      healthyClients: 1,
      watchClients: 0,
      criticalClients: 0,
      computedAt: "2026-07-27T12:00:00Z",
    });
    expect(workspace.operationalHealth).toMatchObject({
      outboxPending: 2,
      pendingApprovals: 3,
      documentsPending: 4,
    });
    expect(workspace.taxDocuments[0]).toEqual({
      id: "staged-1",
      providerKey: "tax-pe-v1",
      externalId: "provider-document-1",
      clientTaxId: "20511111111",
      number: "F001-99",
      issuedAt: "2026-07-01",
      dueAt: "2026-07-31",
      amount: 123.45,
      currency: "PEN",
      status: "pending",
      importedInvoiceId: undefined,
      reviewedAt: undefined,
      rejectionReason: undefined,
      createdAt: "2026-07-27T12:00:00Z",
    });
    expect(workspace.bankMovements[0]).toEqual({
      id: "movement-1",
      providerKey: "bank-open-finance-v1",
      externalId: "bank-external-1",
      occurredAt: "2026-07-27T15:00:00Z",
      amount: 600,
      currency: "PEN",
      direction: "credit",
      reference: "Pago F001-1",
      status: "pending",
      matchedInvoiceId: undefined,
      reconciledPaymentId: undefined,
      reviewedAt: undefined,
      reconciledAt: undefined,
      ignoredReason: undefined,
      createdAt: "2026-07-27T15:01:00Z",
    });

    const page = await gateway.loadInvoicePage({
      search: "demo",
      status: "pending",
      pageSize: 50,
    });
    expect(page).toMatchObject({
      totalCount: 51,
      hasMore: true,
      nextCursor: {
        dueAt: "2026-08-31",
        id: "invoice-page-1",
      },
    });
    expect(page.invoices[0]).toMatchObject({
      id: "invoice-page-1",
      amount: 250,
      outstandingAmount: 250,
      currency: "PEN",
    });
    expect(page.clients[0]).toMatchObject({
      id: "client-1",
      name: "Cliente Demo",
      creditLimit: 5000,
    });
    expect(rpc).toHaveBeenCalledWith("search_invoice_page", {
      search_text: "demo",
      status_filter: "pending",
      cursor_due_at: null,
      cursor_id: null,
      page_size: 50,
    });

    const clientPage = await gateway.loadClientPage({
      search: "demo",
      pageSize: 24,
    });
    expect(clientPage.items[0]).toMatchObject({
      client: {
        id: "client-1",
        name: "Cliente Demo",
        risk: "healthy",
      },
      outstandingAmount: 600,
      availableCredit: 4400,
      openInvoiceCount: 1,
      risk: "healthy",
    });
    expect(rpc).toHaveBeenCalledWith("search_client_page", {
      search_text: "demo",
      cursor_name_key: null,
      cursor_id: null,
      page_size: 24,
    });
  });
});
