import type { SupabaseClient } from "@supabase/supabase-js";
import type { CobraClaroGateway } from "../../domain/contracts/CobraClaroGateway";
import type { CobraClaroSnapshot } from "../../domain/contracts/CobraClaroRepository";
import type {
  ClientActivityPageQuery,
  ClientPage,
  ClientPageQuery,
  InvoicePage,
  InvoicePageQuery,
  PortfolioWindow,
  WorkspaceData,
  WorkspaceQueryGateway,
} from "../../domain/contracts/WorkspaceGateway";
import type { BankMovement, StagedTaxDocument } from "../../domain/models";
import { normalizeAmount, parseCurrency } from "../../domain/money";
import {
  mapClientPageResponse,
  mapClientRiskSummary,
  mapClientWindow,
  mapEvaluationRow,
  mapInvoicePageResponse,
  mapInvoiceRow,
  mapPaymentRow,
  mapPortfolioSummary,
  mapPromiseRow,
  mapWeeklyValueReport,
} from "./SupabaseReadModelMappers";
import {
  mapCollectionRule,
  mapCollectionTask,
  mapInvoiceDispute,
  mapMessageEvent,
} from "./SupabaseOperationalMappers";
import { loadSupabaseOperations } from "./loadSupabaseOperations";
import { subscribeToWorkspaceChanges } from "./subscribeToWorkspaceChanges";
import { throwIfSupabaseError } from "./publicSupabaseError";
import { loadSupabaseCommercialWorkspace } from "./loadSupabaseCommercialWorkspace";
import { supabasePortfolioLimits as limits } from "./supabasePortfolioLimits";
import { loadSupabaseWorkspaceSearch } from "./loadSupabaseWorkspaceSearch";
import { loadSupabaseTaxDocumentPage } from "./loadSupabaseTaxDocumentPage";
import { loadSupabaseClientActivityPage } from "./loadSupabaseClientActivityPage";
import { loadSupabaseActivationFunnel } from "./loadSupabaseActivationFunnel";
import { mapOperationalHealth } from "./mapOperationalHealth";
const { openInvoices: OPEN_INVOICE_LIMIT, recentPaidInvoices: RECENT_PAID_INVOICE_LIMIT, recentPayments: RECENT_PAYMENT_LIMIT, activePromises: ACTIVE_PROMISE_LIMIT, recentEvaluations: RECENT_EVALUATION_LIMIT } = limits;
export class SupabaseCobraClaroGateway implements CobraClaroGateway, WorkspaceQueryGateway {
  constructor(private readonly client: SupabaseClient) {}
  loadCommercialWorkspace = () => loadSupabaseCommercialWorkspace(this.client);
  searchWorkspace = (query: string) =>
    loadSupabaseWorkspaceSearch(this.client, query);
  subscribeToWorkspaceChanges(
    organizationId: string,
    onChange: (table?: string) => void,
  ) {
    return subscribeToWorkspaceChanges(this.client, organizationId, onChange);
  }

  async loadSnapshot(): Promise<CobraClaroSnapshot> {
    return (await this.loadPortfolioWindow()).snapshot;
  }

  async loadInvoicePage(query: InvoicePageQuery): Promise<InvoicePage> {
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 50));
    const pagination = {
      search_text: query.search,
      cursor_due_at: query.cursor?.dueAt ?? null,
      cursor_id: query.cursor?.id ?? null,
      page_size: pageSize,
    };
    const { data, error } =
      query.status === "cancelled"
        ? await this.client.rpc("search_cancelled_invoice_page", pagination)
        : await this.client.rpc("search_invoice_page", {
            ...pagination,
            status_filter: query.status,
          });
    throwIfSupabaseError(error, "No se pudo consultar las facturas.");
    return mapInvoicePageResponse(data);
  }

  async loadClientPage(query: ClientPageQuery): Promise<ClientPage> {
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 24));
    const { data, error } = await this.client.rpc("search_client_page", {
      search_text: query.search,
      cursor_name_key: query.cursor?.nameKey ?? null,
      cursor_id: query.cursor?.id ?? null,
      page_size: pageSize,
    });
    throwIfSupabaseError(error, "No se pudo consultar los clientes.");
    const page = mapClientPageResponse(data);
    const ids = page.items.map((item) => item.client.id);
    if (!ids.length) return page;
    const details = await this.client.rpc("client_contact_details", {
      client_ids: ids,
    });
    throwIfSupabaseError(details.error, "No se pudo consultar los contactos.");
    const detailById = new Map(
      ((details.data as Array<{
        id: string;
        email?: string | null;
        doNotContact?: boolean;
        whatsappOptInAt?: string | null;
      }> | null) ?? []).map((row) => [row.id, row]),
    );
    return {
      ...page,
      items: page.items.map((item) => {
        const detail = detailById.get(item.client.id);
        return {
          ...item,
          client: {
            ...item.client,
            email: detail?.email ?? undefined,
            doNotContact: detail?.doNotContact ?? false,
            whatsappOptInAt: detail?.whatsappOptInAt ?? undefined,
          },
        };
      }),
    };
  }

  loadClientActivityPage = (query: ClientActivityPageQuery) =>
    loadSupabaseClientActivityPage(this.client, query);

  loadActivationFunnel = () => loadSupabaseActivationFunnel(this.client);

  loadTaxDocumentPage = (
    query: import("../../domain/contracts/WorkspaceGateway").TaxDocumentPageQuery,
  ) => loadSupabaseTaxDocumentPage(this.client, query);

  private async loadPortfolioWindow(): Promise<{
    snapshot: CobraClaroSnapshot;
    window: PortfolioWindow;
  }> {
    const [
      openInvoices,
      recentPaidInvoices,
      payments,
      promises,
      evaluations,
    ] = await Promise.all([
      this.client
        .from("invoices")
        .select("*")
        .is("deleted_at", null)
        .in("status", ["pending", "promised"])
        .order("due_at")
        .order("id")
        .limit(OPEN_INVOICE_LIMIT + 1),
      this.client
        .from("invoices")
        .select("*")
        .is("deleted_at", null)
        .eq("status", "paid")
        .order("updated_at", { ascending: false })
        .order("id")
        .limit(RECENT_PAID_INVOICE_LIMIT + 1),
      this.client
        .from("payments")
        .select("*")
        .order("paid_at", { ascending: false })
        .limit(RECENT_PAYMENT_LIMIT),
      this.client
        .from("payment_promises")
        .select("*")
        .is("kept", null)
        .order("promised_for", { ascending: false })
        .limit(ACTIVE_PROMISE_LIMIT),
      this.client
        .from("credit_evaluations")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(RECENT_EVALUATION_LIMIT),
    ]);

    const failure =
      openInvoices.error ??
      recentPaidInvoices.error ??
      payments.error ??
      promises.error ??
      evaluations.error;
    throwIfSupabaseError(failure, "No se pudo cargar la cartera.");

    const openRows = (openInvoices.data ?? []).slice(0, OPEN_INVOICE_LIMIT);
    const recentPaidRows = (recentPaidInvoices.data ?? []).slice(
      0,
      RECENT_PAID_INVOICE_LIMIT,
    );
    const invoiceRows = [...openRows, ...recentPaidRows];

    return {
      snapshot: {
        invoices: invoiceRows.map(mapInvoiceRow),
        payments: (payments.data ?? []).map(mapPaymentRow),
        promises: (promises.data ?? []).map(mapPromiseRow),
        evaluations: (evaluations.data ?? []).map(mapEvaluationRow),
        processedCommands: [],
        outbox: [],
      },
      window: {
        openLimit: OPEN_INVOICE_LIMIT,
        recentPaidLimit: RECENT_PAID_INVOICE_LIMIT,
        openTruncated:
          (openInvoices.data?.length ?? 0) > OPEN_INVOICE_LIMIT,
        recentPaidTruncated:
          (recentPaidInvoices.data?.length ?? 0) > RECENT_PAID_INVOICE_LIMIT,
      },
    };
  }

  async loadWorkspace(): Promise<WorkspaceData> {
    const [taxDocuments, bankMovements, portfolio, summary, clientSummary,
      weeklyValue, health, operations] = await Promise.all([
      this.client
        .from("tax_documents_staging")
        .select(
          "id, provider_key, external_id, client_tax_id, number, issued_at, due_at, currency, amount, status, imported_invoice_id, reviewed_at, rejection_reason, created_at",
        )
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(100),
      this.client
        .from("bank_movements")
        .select(
          "id, provider_key, external_id, occurred_at, amount, currency, direction, reference, status, matched_invoice_id, reconciled_payment_id, reviewed_at, reconciled_at, ignored_reason, created_at",
        )
        .eq("status", "pending")
        .order("occurred_at", { ascending: false })
        .limit(100),
      this.loadPortfolioWindow(),
      this.client.rpc("portfolio_summary"),
      this.client.rpc("client_risk_summary"),
      this.client.rpc("weekly_value_report"),
      this.client.rpc("workspace_operational_health"),
      loadSupabaseOperations(this.client),
    ]);

    const failure =
      taxDocuments.error ??
      bankMovements.error ??
      summary.error ??
      clientSummary.error ??
      health.error;
    throwIfSupabaseError(
      failure ?? weeklyValue.error,
      "No se pudo cargar el resumen autoritativo.",
    );
    const portfolioSummary = mapPortfolioSummary(summary.data);
    const clientRiskSummary = mapClientRiskSummary(clientSummary.data);
    const requiredClientIds = [...new Set(
      portfolio.snapshot.invoices.map((invoice) => invoice.clientId),
    )];
    const requiredTaxIds = (taxDocuments.data ?? []).map(
      (document) => document.client_tax_id,
    );
    const clientWindow = await this.client.rpc("workspace_client_window_v2", {
      required_client_ids: requiredClientIds,
      required_tax_ids: requiredTaxIds,
      base_limit: 100,
    });
    throwIfSupabaseError(clientWindow.error, "No se pudo cargar el directorio.");

    return {
      clients: mapClientWindow(clientWindow.data),
      snapshot: portfolio.snapshot,
      portfolioSummary,
      clientRiskSummary,
      weeklyValueReport: mapWeeklyValueReport(weeklyValue.data),
      portfolioWindow: {
        ...portfolio.window,
        openTruncated:
          portfolio.window.openTruncated ||
          portfolioSummary.openInvoiceCount > portfolio.snapshot.invoices.length,
      },
      operationalHealth: mapOperationalHealth(health.data),
      taxDocuments: (taxDocuments.data ?? []).map(
        (row): StagedTaxDocument => ({
          id: row.id,
          providerKey: row.provider_key,
          externalId: row.external_id,
          clientTaxId: row.client_tax_id,
          number: row.number,
          issuedAt: row.issued_at,
          dueAt: row.due_at,
          amount: normalizeAmount(
            Number(row.amount),
            parseCurrency(row.currency),
          ),
          currency: parseCurrency(row.currency),
          status: row.status,
          importedInvoiceId: row.imported_invoice_id ?? undefined,
          reviewedAt: row.reviewed_at ?? undefined,
          rejectionReason: row.rejection_reason ?? undefined,
          createdAt: row.created_at,
        }),
      ),
      bankMovements: (bankMovements.data ?? []).map(
        (row): BankMovement => ({
          id: row.id,
          providerKey: row.provider_key,
          externalId: row.external_id,
          occurredAt: row.occurred_at,
          amount: normalizeAmount(
            Number(row.amount),
            parseCurrency(row.currency),
          ),
          currency: parseCurrency(row.currency),
          direction: row.direction,
          reference: row.reference,
          status: row.status,
          matchedInvoiceId: row.matched_invoice_id ?? undefined,
          reconciledPaymentId: row.reconciled_payment_id ?? undefined,
          reviewedAt: row.reviewed_at ?? undefined,
          reconciledAt: row.reconciled_at ?? undefined,
          ignoredReason: row.ignored_reason ?? undefined,
          createdAt: row.created_at,
        }),
      ),
      collectionTasks: (operations.collectionTasks.data ?? []).map(mapCollectionTask),
      invoiceDisputes: (operations.invoiceDisputes.data ?? []).map((row) =>
        mapInvoiceDispute(row, portfolioSummary.currency),
      ),
      collectionRules: (operations.collectionRules.data ?? []).map(mapCollectionRule),
      messageEvents: (operations.messageEvents.data ?? []).map(mapMessageEvent),
      messageTemplates: (operations.messageTemplates.data ?? []).map(
        (template) => ({
          id: template.id,
          name: template.name,
          language: template.language,
          status: "approved" as const,
          category: template.category ?? undefined,
        }),
      ),
      whatsappConnected:
        (operations.whatsappConnections.data?.length ?? 0) > 0,
      operationsWindow: {
        pendingTaskCount:
          operations.collectionTasks.count ??
          operations.collectionTasks.data?.length ?? 0,
        openDisputeCount:
          operations.invoiceDisputes.count ??
          operations.invoiceDisputes.data?.length ?? 0,
        tasksTruncated: (operations.collectionTasks.count ?? 0) > 200,
        disputesTruncated: (operations.invoiceDisputes.count ?? 0) > 200,
      },
      ...operations.commercialWorkspace,
    };
  }
}
