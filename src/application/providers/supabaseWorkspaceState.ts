import type { CobraClaroSnapshot } from "../../domain/contracts/CobraClaroRepository";
import type {
  ClientRiskSummary,
  InvoicePage,
  PortfolioSummary,
  PortfolioWindow,
  WeeklyValueReport,
  WorkspaceData,
} from "../../domain/contracts/WorkspaceGateway";
import type { Invoice } from "../../domain/models";
import type { OrganizationContext } from "../../domain/contracts/OrganizationGateway";
import type { CurrentSubscription } from "../../domain/contracts/SubscriptionGateway";
import { defaultRegionalSettings, todayInTimeZone } from "../../domain/region";
import { trialSubscription } from "../../modules/subscriptions/application/loadCurrentSubscription";
import { applicationErrorPresentation } from "../../domain/errors/ApplicationError";

export const emptySnapshot: CobraClaroSnapshot = {
  invoices: [],
  payments: [],
  promises: [],
  evaluations: [],
  processedCommands: [],
  outbox: [],
};

export const emptyClients: WorkspaceData["clients"] = [];

export const emptyPortfolioSummary: PortfolioSummary = {
  currency: "PEN",
  openInvoiceCount: 0,
  portfolio: 0,
  overdueInvoiceCount: 0,
  overdueAmount: 0,
  recovered: 0,
  recoveredThisMonth: 0,
  activePromiseCount: 0,
  activePromiseAmount: 0,
  averageCollectionDays: 0,
  promiseKeptRate: 0,
  collectionEffectiveness: 0,
  baselineCollectionDays: 0,
  attributableRecovered: 0,
  computedAt: new Date(0).toISOString(),
};

export const emptyClientRiskSummary: ClientRiskSummary = {
  totalClients: 0,
  healthyClients: 0,
  watchClients: 0,
  criticalClients: 0,
  computedAt: new Date(0).toISOString(),
};

export const emptyPortfolioWindow: PortfolioWindow = {
  openLimit: 0,
  recentPaidLimit: 0,
  openTruncated: false,
  recentPaidTruncated: false,
};

export const emptyCommercialWorkspace = {
  salesOrders: [],
  notifications: [],
  secureDocuments: [],
  administrativeAudit: [],
  importJobs: [],
  messageTemplateDrafts: [],
} satisfies Pick<
  WorkspaceData,
  | "salesOrders"
  | "notifications"
  | "secureDocuments"
  | "administrativeAudit"
  | "importJobs"
  | "messageTemplateDrafts"
>;

export function commercialWorkspaceState(workspace: WorkspaceData | null) {
  if (!workspace) return emptyCommercialWorkspace;
  return {
    salesOrders: workspace.salesOrders,
    notifications: workspace.notifications,
    secureDocuments: workspace.secureDocuments,
    administrativeAudit: workspace.administrativeAudit,
    importJobs: workspace.importJobs,
    messageTemplateDrafts: workspace.messageTemplateDrafts,
  };
}

export function workspaceCollectionValues(workspace: WorkspaceData | null) {
  return {
    taxDocuments: workspace?.taxDocuments ?? [],
    bankMovements: workspace?.bankMovements ?? [],
    collectionTasks: workspace?.collectionTasks ?? [],
    invoiceDisputes: workspace?.invoiceDisputes ?? [],
    collectionRules: workspace?.collectionRules ?? [],
    messageEvents: workspace?.messageEvents ?? [],
    messageTemplates: workspace?.messageTemplates ?? [],
    whatsappConnected: workspace?.whatsappConnected ?? false,
    operationsWindow: workspace?.operationsWindow ?? {
      pendingTaskCount: 0,
      openDisputeCount: 0,
      tasksTruncated: false,
      disputesTruncated: false,
    },
    operationalHealth: workspace?.operationalHealth ?? null,
  };
}

export function workspaceMetricValues(
  workspace: WorkspaceData | null,
  organization: OrganizationContext | null,
) {
  const timeZone =
    organization?.region.timezone ?? defaultRegionalSettings.timezone;
  return {
    teamMembers: organization?.teamMembers ?? [],
    portfolioSummary: workspace?.portfolioSummary ?? emptyPortfolioSummary,
    clientRiskSummary: workspace?.clientRiskSummary ?? emptyClientRiskSummary,
    portfolioWindow: workspace?.portfolioWindow ?? emptyPortfolioWindow,
    weeklyValueReport:
      workspace?.weeklyValueReport ??
      emptyWeeklyValueReport(todayInTimeZone(timeZone)),
    ...commercialWorkspaceState(workspace),
  };
}

export function organizationStoreValues(
  organization: OrganizationContext | null,
  subscription: CurrentSubscription | null,
) {
  const region = organization?.region ?? defaultRegionalSettings;
  return {
    currency: region.currency,
    region,
    today: todayInTimeZone(region.timezone),
    subscription: subscription ?? trialSubscription(region.currency),
    organizationMemberCount: organization?.memberCount ?? 0,
    enabledCapabilities: organization?.enabledCapabilities ?? ["settings"],
  };
}

export function emptyWeeklyValueReport(today: string): WeeklyValueReport {
  const start = new Date(`${today}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 6);
  return {
    windowStart: start.toISOString().slice(0, 10),
    windowEnd: today,
    recoveredAmount: 0,
    paidInvoiceCount: 0,
    keptPromises: 0,
    brokenPromises: 0,
    completedTasks: 0,
  };
}

export function workspaceFailureMessage(cause: unknown, fallback: string) {
  if (
    cause &&
    typeof cause === "object" &&
    "safeMessage" in cause
  ) {
    const presentation = applicationErrorPresentation(cause);
    return `${presentation.message} Ref. ${presentation.reference}`;
  }
  return cause instanceof Error ? cause.message : fallback;
}

export function mergePageInvoices(
  invoices: Invoice[],
  page: InvoicePage | null,
) {
  if (!page) return invoices;
  const known = new Set(invoices.map((invoice) => invoice.id));
  return [
    ...invoices,
    ...page.invoices.filter((invoice) => !known.has(invoice.id)),
  ];
}

export function mergePageClients(
  clients: WorkspaceData["clients"],
  page: InvoicePage | null,
) {
  if (!page) return clients;
  const known = new Set(clients.map((client) => client.id));
  return [...clients, ...page.clients.filter((client) => !known.has(client.id))];
}
