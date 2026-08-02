import type { CobraClaroSnapshot } from "../../domain/contracts/CobraClaroRepository";
import type {
  Client,
  CurrentUser,
  RegionalSettings,
} from "../../domain/models";
import { importInvoicesCsv } from "../../services/csvImport";
import { authorize } from "../../modules/identity/domain/permissions";
import { createInvoice as executeCreateInvoice } from "../../modules/invoicing/application/createInvoice";
import { importInvoices as executeImportInvoices } from "../../modules/invoicing/application/importInvoices";
import { registerPayment as executeRegisterPayment } from "../../modules/payments/application/registerPayment";
import { registerPromise as executeRegisterPromise } from "../../modules/collections/application/registerPromise";
import { recordCreditEvaluation } from "../../modules/credit/application/recordCreditEvaluation";
import { riskForClient } from "../../domain/portfolio";
import type { CobraClaroStore } from "../providers/CobraClaroContext";

export type LocalWorkspaceActions = Pick<
  CobraClaroStore,
  | "createInvoice"
  | "registerPayment"
  | "registerPromise"
  | "addEvaluation"
  | "importCsv"
  | "syncTaxDocuments"
  | "reviewTaxDocument"
  | "refreshWorkspace"
  | "syncBankMovements"
  | "reviewBankMovement"
  | "loadApiClients"
  | "createApiClient"
  | "rotateApiClient"
  | "revokeApiClient"
  | "resetDemo"
  | "saveClient"
  | "archiveClient"
>;

export interface LocalWorkspaceActionDependencies {
  user: CurrentUser | null;
  state: CobraClaroSnapshot;
  clients: Client[];
  region: RegionalSettings;
  resetSnapshot: CobraClaroSnapshot;
  updateState: (
    transform: (current: CobraClaroSnapshot) => CobraClaroSnapshot,
  ) => void;
  createId: () => string;
  now: () => Date;
  todayForTimeZone: (timezone: string) => string;
}

export function createLocalWorkspaceActions({
  user,
  state,
  clients,
  region,
  resetSnapshot,
  updateState,
  createId,
  now,
  todayForTimeZone,
}: LocalWorkspaceActionDependencies): LocalWorkspaceActions {
  const loadClientActions = async () =>
    (await import("./createLocalClientActions")).createLocalClientActions({
      user,
      state,
      clients,
      updateState,
      createId,
    });
  return {
    saveClient: async (...args) => (await loadClientActions()).saveClient(...args),
    archiveClient: async (...args) =>
      (await loadClientActions()).archiveClient(...args),
    async createInvoice(invoice) {
      authorize(user, "invoice:create");
      updateState((current) =>
        executeCreateInvoice(current, {
          commandId: createId(),
          eventId: createId(),
          invoiceId: `inv-${createId()}`,
          issuedAt: todayForTimeZone(region.timezone),
          occurredAt: now().toISOString(),
          invoice,
        }),
      );
    },
    async registerPayment(invoiceId, amount, method, reference) {
      authorize(user, "payment:register");
      const invoice = state.invoices.find((item) => item.id === invoiceId);
      if (!invoice) throw new Error("La factura no existe.");
      updateState((current) =>
        executeRegisterPayment(current, {
          commandId: createId(),
          eventId: createId(),
          paymentId: `pay-${createId()}`,
          invoiceId,
          amount,
          currency: invoice.currency,
          method,
          reference,
          occurredAt: now().toISOString(),
        }),
      );
    },
    async registerPromise(invoiceId, promisedFor, promisedAmount, note) {
      authorize(user, "promise:register");
      const invoice = state.invoices.find((item) => item.id === invoiceId);
      if (!invoice) throw new Error("La factura no existe.");
      updateState((current) =>
        executeRegisterPromise(current, {
          commandId: createId(),
          eventId: createId(),
          promiseId: `promise-${createId()}`,
          invoiceId,
          promisedFor,
          promisedAmount,
          currency: invoice.currency,
          note,
          occurredAt: now().toISOString(),
        }),
      );
    },
    async addEvaluation(evaluation) {
      authorize(user, "credit:evaluate");
      const evaluationId = `evaluation-${createId()}`;
      updateState((current) =>
        recordCreditEvaluation(current, {
          commandId: createId(),
          eventId: createId(),
          evaluationId,
          occurredAt: now().toISOString(),
          evaluation,
        }),
      );
      const client = clients.find(
        (candidate) => candidate.id === evaluation.clientId,
      );
      if (!client) throw new Error("El cliente no existe.");
      return {
        evaluationId,
        clientId: evaluation.clientId,
        requestedAmount: evaluation.requestedAmount,
        availableCredit: evaluation.availableCredit,
        currency: evaluation.currency,
        risk: riskForClient(
          client,
          state.invoices,
          todayForTimeZone(region.timezone),
        ),
        decision: evaluation.decision,
        rationale: evaluation.rationale,
      };
    },
    async importCsv(csv) {
      authorize(user, "portfolio:import");
      const parsed = importInvoicesCsv(
        csv,
        clients,
        state.invoices,
        region.currency,
        createId,
      );
      if (parsed.invoices.length) {
        updateState((current) =>
          executeImportInvoices(current, {
            commandId: createId(),
            eventId: createId(),
            occurredAt: now().toISOString(),
            invoices: parsed.invoices,
          }),
        );
      }
      return parsed.result;
    },
    async syncTaxDocuments() {
      throw new Error(
        "La sincronización tributaria requiere el runtime autoritativo.",
      );
    },
    async reviewTaxDocument() {
      throw new Error(
        "La revisión tributaria requiere el runtime autoritativo.",
      );
    },
    async refreshWorkspace() {},
    async syncBankMovements() {
      throw new Error(
        "La sincronización bancaria requiere el runtime autoritativo.",
      );
    },
    async reviewBankMovement() {
      throw new Error(
        "La conciliación bancaria requiere el runtime autoritativo.",
      );
    },
    async loadApiClients() {
      authorize(user, "integration:manage");
      return [];
    },
    async createApiClient() {
      throw new Error(
        "Las credenciales requieren el runtime autoritativo.",
      );
    },
    async rotateApiClient() {
      throw new Error(
        "Las credenciales requieren el runtime autoritativo.",
      );
    },
    async revokeApiClient() {
      throw new Error(
        "Las credenciales requieren el runtime autoritativo.",
      );
    },
    async resetDemo() {
      authorize(user, "workspace:reset");
      updateState(() => resetSnapshot);
    },
  };
}
