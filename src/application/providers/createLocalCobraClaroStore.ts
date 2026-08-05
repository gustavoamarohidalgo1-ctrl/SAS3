import type { Dispatch, SetStateAction } from "react";
import type { CobraClaroSnapshot } from "../../domain/contracts/CobraClaroRepository";
import type {
  InvoicePageQuery,
} from "../../domain/contracts/WorkspaceGateway";
import type { Client, CurrentUser, TeamMember } from "../../domain/models";
import { collectionMetrics, riskForClient } from "../../domain/portfolio";
import { todayInTimeZone } from "../../domain/region";
import { createLocalWorkspaceActions } from "../workspace/createLocalWorkspaceActions";
import {
  initialLocalSnapshot,
  localRegion,
} from "../workspace/localWorkspaceState";
import type { CobraClaroStore } from "./CobraClaroContext";
import type { LocalExtendedActions } from "./createLocalExtendedActionProxies";
import { localOperationalActions } from "./localOperationalActions";
import { buildWeeklyValueReport } from "../../modules/analytics/application/buildWeeklyValueReport";

// Constantes del runtime demo compartidas entre recálculos del store para que
// las porciones del contexto conserven su identidad. No mutar jamás.
const emptyCollection: never[] = [];

const localMessageTemplates: CobraClaroStore["messageTemplates"] = [
  {
    id: "demo-template-reminder",
    name: "recordatorio_factura",
    language: "es_PE",
    status: "approved",
    category: "UTILITY",
  },
];

const localOperationsWindow: CobraClaroStore["operationsWindow"] = {
  pendingTaskCount: 0,
  openDisputeCount: 0,
  tasksTruncated: false,
  disputesTruncated: false,
};

const localEnabledCapabilities: string[] = [
  "dashboard", "portfolio", "clients", "commercial", "messages",
  "operations", "portal", "automation", "analytics", "vision", "settings",
];

const localSubscription: CobraClaroStore["subscription"] = {
  plan: "growth",
  planName: "Crecimiento",
  status: "active",
  currency: "PEN",
  monthlyPriceMinor: 24900,
  currencyFractionDigits: 2,
  cancelAtPeriodEnd: false,
  entitlements: {
    invoicesPerMonth: 500,
    users: 5,
    apiAccess: true,
    automation: true,
  },
};

export function createLocalCobraClaroStore({
  state,
  clients,
  user,
  teamMembers,
  extendedActions,
  loadInvoicePage,
  loadClientPage,
  loadClientActivityPage,
  loadTaxDocumentPage,
  setState,
}: {
  state: CobraClaroSnapshot;
  clients: Client[];
  user: CurrentUser | null;
  teamMembers: TeamMember[];
  extendedActions: LocalExtendedActions;
  loadInvoicePage: (query: InvoicePageQuery) => Promise<void>;
  loadClientPage: CobraClaroStore["loadClientPage"];
  loadClientActivityPage: CobraClaroStore["loadClientActivityPage"];
  loadTaxDocumentPage: CobraClaroStore["loadTaxDocumentPage"];
  setState: Dispatch<SetStateAction<CobraClaroSnapshot>>;
}): Omit<CobraClaroStore, "invoicePage"> {
  const today = todayInTimeZone(localRegion.timezone);
  const metrics = collectionMetrics(state.invoices, state.payments, "PEN", today);
  const activePromises = state.promises.filter(
    (promise) => promise.status === "active",
  );
  const actions = createLocalWorkspaceActions({
    user,
    state,
    clients,
    region: localRegion,
    resetSnapshot: initialLocalSnapshot,
    updateState: (transform) => setState(transform),
    createId: () => crypto.randomUUID(),
    now: () => new Date(),
    todayForTimeZone: todayInTimeZone,
  });
  return {
    ...state,
    ...actions,
    ...localOperationalActions,
    ...extendedActions,
    clients,
    teamMembers,
    taxDocuments: emptyCollection,
    bankMovements: emptyCollection,
    collectionTasks: emptyCollection,
    invoiceDisputes: emptyCollection,
    collectionRules: emptyCollection,
    messageEvents: emptyCollection,
    messageTemplates: localMessageTemplates,
    whatsappConnected: false,
    operationsWindow: localOperationsWindow,
    operationalHealth: {
      computedAt: new Date().toISOString(),
      outboxPending: state.outbox?.length ?? 0,
      outboxOldestSeconds: 0,
      messagesQueued: 0,
      pendingApprovals: 0,
      recentProviderFailures: 0,
      documentsPending: 0,
      recentDocumentFailures: 0,
      openReconciliationExceptions: 0,
      deadLetters: 0,
    },
    portfolioSummary: {
      currency: "PEN",
      openInvoiceCount: state.invoices.filter(
        (invoice) => ["pending", "promised"].includes(invoice.status),
      ).length,
      portfolio: metrics.portfolio,
      overdueInvoiceCount: metrics.overdue.length,
      overdueAmount: metrics.overdueAmount,
      recovered: metrics.recovered,
      recoveredThisMonth: collectionMetrics(
        state.invoices,
        state.payments.filter(
          (payment) => payment.paidAt.slice(0, 7) === today.slice(0, 7),
        ),
        "PEN",
        today,
      ).recovered,
      activePromiseCount: activePromises.length,
      activePromiseAmount: activePromises.reduce(
        (total, promise) => total + promise.promisedAmount,
        0,
      ),
      averageCollectionDays: metrics.averageCollectionDays,
      computedAt: new Date().toISOString(),
    },
    clientRiskSummary: {
      totalClients: clients.length,
      healthyClients: clients.filter(
        (client) => riskForClient(client, state.invoices, today) === "healthy",
      ).length,
      watchClients: clients.filter(
        (client) => riskForClient(client, state.invoices, today) === "watch",
      ).length,
      criticalClients: clients.filter(
        (client) => riskForClient(client, state.invoices, today) === "critical",
      ).length,
      computedAt: new Date().toISOString(),
    },
    portfolioWindow: {
      openLimit: state.invoices.length,
      recentPaidLimit: state.invoices.length,
      openTruncated: false,
      recentPaidTruncated: false,
    },
    weeklyValueReport: buildWeeklyValueReport({
      payments: state.payments,
      promises: state.promises,
      collectionTasks: [],
      currency: "PEN",
      today,
    }),
    salesOrders: emptyCollection,
    notifications: emptyCollection,
    secureDocuments: emptyCollection,
    administrativeAudit: emptyCollection,
    importJobs: emptyCollection,
    messageTemplateDrafts: emptyCollection,
    invoicePageLoading: false,
    loadInvoicePage,
    loadClientPage,
    loadClientActivityPage,
    loadTaxDocumentPage,
    loadActivationFunnel: async () => ({ entries: [] }),
    searchWorkspace: async (query) => {
      const normalized = query.trim().toLocaleLowerCase(localRegion.locale);
      return [
        ...clients.filter((client) =>
          `${client.name} ${client.ruc}`.toLocaleLowerCase(
            localRegion.locale,
          ).includes(normalized)).map((client) => ({
          key: `client:${client.id}` as const,
          kind: "client" as const,
          title: client.name,
          detail: client.ruc,
        })),
        ...state.invoices.filter((invoice) => invoice.number.toLocaleLowerCase(
          localRegion.locale,
        ).includes(normalized)).map((invoice) => ({
          key: `invoice:${invoice.id}` as const,
          kind: "invoice" as const,
          title: invoice.number,
          detail: invoice.status,
        })),
      ].slice(0, 30);
    },
    user,
    loading: false,
    workspaceError: null,
    runtime: "local",
    enabledCapabilities: localEnabledCapabilities,
    currency: "PEN",
    region: localRegion,
    today,
    subscription: localSubscription,
    organizationMemberCount: 3,
  };
}
