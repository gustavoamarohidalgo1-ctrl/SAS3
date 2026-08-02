import type { ApiClientGateway } from "../../domain/contracts/ApiClientGateway";
import type {
  CoreWorkspaceCommandGateway,
  WorkspaceData,
} from "../../domain/contracts/WorkspaceGateway";
import { assertSameCurrency } from "../../domain/money";
import { authorize } from "../../modules/identity/domain/permissions";
import {
  createApiClient as executeCreateApiClient,
  listApiClients as executeListApiClients,
  revokeApiClient as executeRevokeApiClient,
  rotateApiClient as executeRotateApiClient,
} from "../../modules/integrations/application/manageApiClients";
import type { CurrentUser, Invoice } from "../../domain/models";
import type { OrganizationContext } from "../../domain/contracts/OrganizationGateway";
import type { CobraClaroStore } from "../providers/CobraClaroContext";
import { createSupabaseOperationalActions } from "./createSupabaseOperationalActions";
import { runSupabaseCsvImport } from "./runSupabaseCsvImport";
import { ApplicationError } from "../../domain/errors/ApplicationError";

export type SupabaseWorkspaceActions = Pick<
  CobraClaroStore,
  | "createInvoice"
  | "registerPayment"
  | "registerPromise"
  | "addEvaluation"
  | "importCsv"
  | "syncTaxDocuments"
  | "reviewTaxDocument"
  | "syncBankMovements"
  | "reviewBankMovement"
  | "completeCollectionTask"
  | "createInvoiceDispute"
  | "updateInvoiceDispute"
  | "saveCollectionRule"
  | "loadApiClients"
  | "createApiClient"
  | "rotateApiClient"
  | "revokeApiClient"
  | "resetDemo"
>;

export interface SupabaseWorkspaceActionDependencies {
  commandGateway: CoreWorkspaceCommandGateway;
  apiClientGateway: ApiClientGateway;
  user: CurrentUser | null;
  organization: OrganizationContext | null;
  workspace: WorkspaceData | null;
  invoices: Invoice[];
  clients: WorkspaceData["clients"];
  createId: () => string;
  now: () => Date;
  todayForTimeZone: (timezone: string) => string;
}

function invoiceNotFound() {
  return new ApplicationError("INVOICE_NOT_FOUND", "La factura no existe.", 404);
}

export function createSupabaseWorkspaceActions({
  commandGateway,
  apiClientGateway,
  user,
  organization,
  workspace,
  invoices,
  clients,
  createId,
  now,
  todayForTimeZone,
}: SupabaseWorkspaceActionDependencies): SupabaseWorkspaceActions {
  function requireWorkspace() {
    if (!workspace) {
      throw new ApplicationError("TENANT_CONTEXT_MISSING",
        "El espacio de trabajo no está cargado.", 503, { retriable: true });
    }
    return workspace;
  }
  function requireOrganization() {
    if (!organization) {
      throw new ApplicationError("TENANT_CONTEXT_MISSING",
        "El contexto organizacional no está cargado.", 503, { retriable: true });
    }
    return organization;
  }
  const operationalActions = createSupabaseOperationalActions(
    { commandGateway, user, workspace, createId },
  );
  return {
    ...operationalActions,
    async createInvoice(invoice) {
      authorize(user, "invoice:create");
      requireWorkspace();
      const loadedOrganization = requireOrganization();
      assertSameCurrency(loadedOrganization.region.currency, invoice.currency);
      await commandGateway.createInvoice({
        commandId: createId(),
        number: invoice.number,
        clientId: invoice.clientId,
        issuedAt: todayForTimeZone(loadedOrganization.region.timezone),
        dueAt: invoice.dueAt,
        amount: invoice.amount,
        currency: loadedOrganization.region.currency,
      });
    },
    async registerPayment(invoiceId, amount, method, reference) {
      authorize(user, "payment:register");
      requireWorkspace();
      const invoice = invoices.find((item) => item.id === invoiceId);
      if (!invoice) throw invoiceNotFound();
      await commandGateway.registerPayment({
        commandId: createId(),
        invoiceId,
        amount,
        currency: invoice.currency,
        method,
        reference,
      });
    },
    async registerPromise(invoiceId, promisedFor, promisedAmount, note) {
      authorize(user, "promise:register");
      const invoice = invoices.find((item) => item.id === invoiceId);
      if (!invoice) throw invoiceNotFound();
      await commandGateway.registerPromise({
        commandId: createId(),
        invoiceId,
        promisedFor,
        promisedAmount,
        currency: invoice.currency,
        note,
      });
    },
    async addEvaluation(evaluation) {
      authorize(user, "credit:evaluate");
      const result = await commandGateway.recordEvaluation({
        commandId: createId(),
        evaluation,
      });
      return result;
    },
    async importCsv(csv) {
      authorize(user, "portfolio:import");
      requireWorkspace();
      const loadedOrganization = requireOrganization();
      return runSupabaseCsvImport({
        csv, clients, invoices, organization: loadedOrganization,
        commandGateway, createId,
        today: todayForTimeZone(loadedOrganization.region.timezone),
      });
    },
    async syncTaxDocuments(dateFrom, dateTo) {
      authorize(user, "portfolio:import");
      requireWorkspace();
      return commandGateway.enqueueTaxSync({
        commandId: createId(),
        dateFrom,
        dateTo,
      });
    },
    async reviewTaxDocument(stagedDocumentId, decision, rejectionReason) {
      authorize(user, "tax-document:review");
      requireWorkspace();
      const result = await commandGateway.reviewTaxDocument({
        commandId: createId(),
        stagedDocumentId,
        decision,
        rejectionReason,
      });
      return result;
    },
    async syncBankMovements(dateFrom, dateTo) {
      authorize(user, "bank-movement:review");
      requireWorkspace();
      return commandGateway.enqueueBankSync({
        commandId: createId(),
        dateFrom,
        dateTo,
      });
    },
    async reviewBankMovement(
      movementId,
      decision,
      invoiceId,
      ignoredReason,
    ) {
      authorize(user, "bank-movement:review");
      requireWorkspace();
      const result = await commandGateway.reviewBankMovement({
        commandId: createId(),
        movementId,
        decision,
        invoiceId,
        ignoredReason,
      });
      return result;
    },
    async loadApiClients() {
      authorize(user, "integration:manage");
      return executeListApiClients(apiClientGateway);
    },
    async createApiClient(input) {
      authorize(user, "integration:manage");
      return executeCreateApiClient(apiClientGateway, input, now());
    },
    async rotateApiClient(apiClient) {
      authorize(user, "integration:manage");
      return executeRotateApiClient(apiClientGateway, apiClient, now());
    },
    async revokeApiClient(apiClient) {
      authorize(user, "integration:manage");
      await executeRevokeApiClient(apiClientGateway, apiClient);
    },
    async resetDemo() {
      throw new Error(
        "El entorno productivo no permite restablecer datos autoritativos.",
      );
    },
  };
}
