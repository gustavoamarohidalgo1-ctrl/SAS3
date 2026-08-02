import { lazy, Suspense } from "react";
import type { CobraClaroStore } from "../../application/providers/CobraClaroContext";
import type { ViewName } from "../../app/view";
import type { CreditEvaluation } from "../../domain/models";
import type { InvoiceFilter } from "../invoicing/InvoiceTable";
import type { CreditEvaluationDecision } from "../../domain/contracts/WorkspaceGateway";
import { CapabilityBoundary } from "./components/CapabilityBoundary";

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

function ViewLoading() {
  return (
    <div className="panel advanced-empty" role="status" aria-live="polite">
      <strong>Cargando módulo…</strong>
      <span>Preparando la capacidad seleccionada.</span>
    </div>
  );
}

function DemoCapabilityNotice({ children }: { children: string }) {
  return (
    <div className="import-result warning" role="status">
      <strong>Vista demostrativa.</strong> {children}
    </div>
  );
}

export function WorkspaceViews({
  view,
  store,
  search,
  status,
  onSearch,
  onStatus,
  onPayment,
  onPromise,
  onEvaluation,
  onNavigate,
  onReset,
}: {
  view: ViewName;
  store: CobraClaroStore;
  search: string;
  status: InvoiceFilter;
  onSearch: (value: string) => void;
  onStatus: (value: InvoiceFilter) => void;
  onPayment: (invoiceId: string) => void;
  onPromise: (invoiceId: string) => void;
  onEvaluation: (
    evaluation: Omit<CreditEvaluation, "id" | "createdAt">,
  ) => Promise<CreditEvaluationDecision>;
  onNavigate: (view: ViewName) => void;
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
      <Suspense fallback={<ViewLoading />}>
        <>
          {view === "dashboard" && (
            <DashboardView
              {...sharedInvoiceProps}
              collectionTasks={store.collectionTasks}
              invoiceDisputes={store.invoiceDisputes}
              weeklyValueReport={store.weeklyValueReport}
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
          {view === "automation" && (
            <>
              <AutomationView />
            </>
          )}
          {view === "analytics" && <AnalyticsView />}
          {view === "vision" && <VisionView />}
          {view === "settings" && (
            <SettingsView
              onReset={onReset}
              onOpenVision={() => onNavigate("vision")}
            />
          )}
        </>
      </Suspense>
    </CapabilityBoundary>
  );
}
