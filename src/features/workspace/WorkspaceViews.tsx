import { lazy, Suspense } from "react";
import type { CobraClaroStore } from "../../application/providers/CobraClaroContext";
import type { ViewName } from "../../app/view";
import type { CreditEvaluation, PaymentMethod } from "../../domain/models";
import type { InvoiceFilter } from "../invoicing/InvoiceTable";
import type { CreditEvaluationDecision } from "../../domain/contracts/WorkspaceGateway";
import { CapabilityBoundary } from "./components/CapabilityBoundary";
import type { WorkspaceRouteStatus } from "./workspaceNavigation";
import type { SettingsSection } from "../settings/settingsNavigation";
import { navigationForView } from "../../app/navigation";
import { DemoCapabilityNotice, RouteFallback, ViewLoading } from "./components/RouteFallback";
const AnalyticsView = lazy(async () => {
  const module = await import("../analytics/AnalyticsView");
  return { default: module.AnalyticsView };
});
const AutomationView = lazy(async () => {
  const module = await import("../automation/AutomationView");
  return { default: module.AutomationView };
});
const ClientsView = lazy(async () => {
  const module = await import("../clients/ClientsView");
  return { default: module.ClientsView };
});
const CommercialView = lazy(async () => {
  const module = await import("../commercial/CommercialView");
  return { default: module.CommercialView };
});
const DashboardView = lazy(async () => {
  const module = await import("../dashboard/DashboardView");
  return { default: module.DashboardView };
});
const PortfolioView = lazy(async () => {
  const module = await import("../invoicing/PortfolioView");
  return { default: module.PortfolioView };
});
const MessagesView = lazy(async () => {
  const module = await import("../messaging/MessagesView");
  return { default: module.MessagesView };
});
const TemplateDraftPanel = lazy(async () => {
  const module = await import("../messaging/TemplateDraftPanel");
  return { default: module.TemplateDraftPanel };
});
const OperationsView = lazy(async () => {
  const module = await import("../operations/OperationsView");
  return { default: module.OperationsView };
});
const CustomerPortalView = lazy(async () => {
  const module = await import("../portal/CustomerPortalView");
  return { default: module.CustomerPortalView };
});
const SettingsView = lazy(async () => {
  const module = await import("../settings/SettingsView");
  return { default: module.SettingsView };
});
const ReconciliationView = lazy(async () => {
  const module = await import("../reconciliation/ReconciliationView");
  return { default: module.ReconciliationView };
});
const TaxDocumentReviewPanel = lazy(async () => {
  const module = await import("../tax/TaxDocumentReviewPanel");
  return { default: module.TaxDocumentReviewPanel };
});
const VisionView = lazy(async () => {
  const module = await import("../vision/VisionView");
  return { default: module.VisionView };
});
export function WorkspaceViews({
  view,
  routeStatus,
  settingsSection,
  store,
  search,
  status,
  onSearch,
  onStatus,
  onPayment,
  onPromise,
  onBulkPayment,
  onEvaluation,
  onNavigate,
  onNavigateSettings,
  onReset,
}: {
  view: ViewName;
  routeStatus: WorkspaceRouteStatus;
  settingsSection: SettingsSection;
  store: CobraClaroStore;
  search: string;
  status: InvoiceFilter;
  onSearch: (value: string) => void;
  onStatus: (value: InvoiceFilter) => void;
  onPayment: (invoiceId: string) => void;
  onPromise: (invoiceId: string) => void;
  onBulkPayment?: (
    invoiceIds: string[],
    method: PaymentMethod,
    reference: string,
  ) => Promise<void>;
  onEvaluation: (
    evaluation: Omit<CreditEvaluation, "id" | "createdAt">,
  ) => Promise<CreditEvaluationDecision>;
  onNavigate: (view: ViewName) => void;
  onNavigateSettings: (section: SettingsSection) => void;
  onReset: () => Promise<void>;
}) {
  const {
    clients,
    invoices,
    payments,
    promises,
    currency,
    region,
    today,
    portfolioSummary,
    portfolioWindow,
    invoicePage,
    invoicePageLoading,
    loadInvoicePage,
    loadClientPage,
  } = store;
  if (routeStatus !== "matched") {
    return <RouteFallback
      status={routeStatus}
      onContinue={() => onNavigate(view)}
    />;
  }
  const sharedInvoiceProps = {
    clients,
    invoices,
    payments,
    promises,
    currency,
    today,
    locale: region.locale,
    taxIdLabel: region.taxIdLabel,
    search,
    status,
    onSearch,
    onStatus,
    onPayment,
    onPromise,
    portfolioSummary,
    portfolioWindow,
  };
  return (
    <CapabilityBoundary key={view} capability={view}>
      <Suspense fallback={<ViewLoading label={navigationForView(view).title} />}>
        <>
          {view === "dashboard" && (
            <DashboardView
              {...sharedInvoiceProps}
              collectionTasks={store.collectionTasks}
              invoiceDisputes={store.invoiceDisputes}
              weeklyValueReport={store.weeklyValueReport}
              userRole={store.user?.role}
              onEvaluation={onEvaluation}
              onOpenOperations={() => onNavigate("operations")}
            />
          )}
          {view === "portfolio" && (
            <PortfolioView
              {...sharedInvoiceProps}
              invoicePage={invoicePage}
              invoicePageLoading={invoicePageLoading}
              loadInvoicePage={loadInvoicePage}
              onBulkPayment={onBulkPayment}
            />
          )}
          {view === "clients" && (
            <ClientsView
              taxIdLabel={region.taxIdLabel}
              locale={region.locale}
              loadClientPage={loadClientPage}
              loadClientActivityPage={store.loadClientActivityPage}
            />
          )}
          {view === "commercial" && <CommercialView />}
          {view === "messages" && (
            <>
              <MessagesView />
              <TemplateDraftPanel />
            </>
          )}
          {view === "operations" && (
            <>
              <TaxDocumentReviewPanel />
              <OperationsView />
              <ReconciliationView />
            </>
          )}
          {view === "portal" && (
            <>
              {store.runtime === "local" && (
                <DemoCapabilityNotice>
                  Los enlaces opacos solo se generan en el runtime Supabase.
                </DemoCapabilityNotice>
              )}
              <CustomerPortalView />
            </>
          )}
          {view === "automation" && <AutomationView />}
          {view === "analytics" && <AnalyticsView />}
          {view === "vision" && <VisionView />}
          {view === "settings" && (
            <SettingsView
              section={settingsSection}
              onSectionChange={onNavigateSettings}
              onReset={onReset}
              onOpenVision={() => onNavigate("vision")}
            />
          )}
        </>
      </Suspense>
    </CapabilityBoundary>
  );
}
