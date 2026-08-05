import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useAppRouter } from "../../app/router";
import { useCobraClaro } from "../../application/providers/CobraClaroProvider";
import { formatMoney } from "../../shared/lib/formatters";
import { daysFromDue, outstanding } from "../../domain/portfolio";
import type {
  WorkspaceNotification,
  WorkspaceSearchResult,
} from "../../domain/models";
import { LoginScreen, Sidebar, Topbar } from "./components/WorkspaceShell";
import type { WorkspaceCommand } from "./components/WorkspaceTopbar";
import { DemoSafetyBanner } from "./components/DemoSafetyBanner";
import { MobileNavigation } from "./components/MobileNavigation";
import { WorkspacePageHeading } from "./components/WorkspacePageHeading";
import { WorkspaceModalLayer } from "./components/WorkspaceModalLayer";
import { WorkspaceTour } from "./components/WorkspaceTour";
import { WorkspaceViews } from "./WorkspaceViews";
import {
  applicationErrorPresentation,
  toApplicationError,
} from "../../domain/errors/ApplicationError";
import { emitOperationFailure } from "../../app/telemetry/operationTelemetry";
import { executeWorkspaceAction } from "./executeWorkspaceAction";
import { resolveWorkspaceNavigation } from "./workspaceNavigation";
import { useDeferredBulkPayments } from "../invoicing/useDeferredBulkPayments";
import { DeferredPaymentToast } from "../invoicing/DeferredPaymentToast";
import { MobileQuickActions } from "./components/MobileQuickActions";
import { useWorkspaceExperience } from "./useWorkspaceExperience";
import { WorkspacePeekPanel } from "./components/WorkspacePeekPanel";
import { openWorkspacePeek } from "./workspacePeek";
import { usePortfolioFilters } from "./usePortfolioFilters";
export default function WorkspaceApp() {
  const store = useCobraClaro();
  const { invoices, currency, region, today, user, loading, workspaceError,
    runtime, subscription, login, logout, registerBulkPayments, addEvaluation,
    resetDemo } = store;
  const { pathname, search: routeSearch, navigate } = useAppRouter();
  const {
    items: runtimeNavigation,
    view,
    routeStatus,
    setView,
    settingsSection,
    setSettingsSection,
    pageMetadata,
  } = resolveWorkspaceNavigation(store.enabledCapabilities, pathname, navigate);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return window.localStorage.getItem("cobraclaro:sidebar-collapsed") === "true"; }
    catch { return false; } });
  const { alertPreferences, brand } = useWorkspaceExperience();
  useEffect(() => {
    const update = () => { document.documentElement.dataset.scrolled = window.scrollY > 24 ? "true" : "false"; };
    update(); window.addEventListener("scroll", update, { passive: true });
    return () => { window.removeEventListener("scroll", update); delete document.documentElement.dataset.scrolled; };
  }, []);
  const [showNewInvoice, setShowNewInvoice] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [paymentInvoiceId, setPaymentInvoiceId] = useState<string>();
  const [promiseInvoiceId, setPromiseInvoiceId] = useState<string>();
  const [toast, setToast] = useState<string>();
  const { search, setSearch, status, setStatus } = usePortfolioFilters();
  const routedSearch =
    view === "portfolio"
      ? (new URLSearchParams(routeSearch).get("q") ?? search)
      : search;
  const workspaceNotifications = useMemo<WorkspaceNotification[]>(() => {
    if (store.notifications?.length) return store.notifications;
    const overdue = invoices.filter((invoice) =>
      !["paid", "cancelled"].includes(invoice.status) &&
      daysFromDue(invoice.dueAt, today) > 0
    );
    if (!overdue.length) return [];
    const amount = overdue.reduce(
      (total, invoice) => total + outstanding(invoice),
      0,
    );
    return [{
      id: "local:overdue-summary",
      kind: "invoice",
      severity: overdue.length >= 4 ? "critical" : "warning",
      title: `${overdue.length} facturas vencidas`,
      detail: `${formatMoney(amount, currency)} requieren seguimiento.`,
      createdAt: new Date().toISOString(),
    }];
  }, [currency, invoices, store.notifications, today]);
  const workspaceCommands = useMemo<WorkspaceCommand[]>(() => [
    { id: "dashboard", label: "Ir a Resumen", detail: "Abrir prioridades e indicadores", group: "Navegación",
      defaultShortcut: "1", run: () => setView("dashboard") },
    { id: "portfolio", label: "Ir a Cartera", detail: "Gestionar facturas y pagos", group: "Navegación",
      defaultShortcut: "2", run: () => setView("portfolio") },
    { id: "clients", label: "Ir a Clientes", detail: "Abrir el directorio 360°", group: "Navegación",
      defaultShortcut: "3", run: () => setView("clients") },
    { id: "operations", label: "Abrir agenda", detail: "Tareas, disputas y conciliación", group: "Navegación",
      defaultShortcut: "4", run: () => setView("operations") },
    { id: "newInvoice", label: "Crear factura", detail: "Abrir el formulario de factura", group: "Creación",
      defaultShortcut: "n", run: () => setShowNewInvoice(true) },
    { id: "import", label: "Importar cartera", detail: "Validar un archivo CSV", group: "Datos",
      defaultShortcut: "i", run: () => setShowImport(true) },
  ], [setView]);
  const dateHeading = new Intl.DateTimeFormat(region.locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: region.timezone,
  })
    .format(new Date())
    .toLocaleUpperCase(region.locale);
  const execute = (action: () => Promise<void>, onSuccess: () => void) =>
    executeWorkspaceAction(action, onSuccess, view, setToast);
  const { pending: pendingBulkPayment, schedule: scheduleBulkPayment,
    undo: undoBulkPayment } = useDeferredBulkPayments({ invoices,
    registerBulkPayments,
    onComplete: (count) => setToast(`${count} pagos registrados correctamente.`),
    onError: (cause) => setToast(applicationErrorPresentation(
      toApplicationError(cause),
    ).message),
  });

  if (loading) {
    return (
      <main className="login-page">
        <section className="login-card">
          <span className="eyebrow">CARGANDO</span>
          <h1>Preparando tu espacio de trabajo…</h1>
        </section>
      </main>
    );
  }
  if (!user) {
    return (
      <LoginScreen
        onLogin={login}
        runtime={runtime}
        initialError={workspaceError ?? undefined}
      />
    );
  }

  return (
    <div className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}
      data-visual-preset={brand.visualPreset}
      data-corner-style={brand.cornerStyle}
      style={{ "--workspace-accent": brand.accent } as CSSProperties}>
      <Sidebar
        view={view}
        setView={setView}
        open={sidebarOpen}
        close={() => setSidebarOpen(false)}
        planName={subscription.planName}
        organizationName={user.organizationName}
        userName={user.name}
        userRole={user.role}
        brandName={brand.productName}
        brandLogo={brand.logoDataUrl}
        navigationItems={runtimeNavigation}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={() => setSidebarCollapsed((current) => {
          const next = !current;
          try { window.localStorage.setItem("cobraclaro:sidebar-collapsed", String(next)); }
          catch { /* La preferencia permanece durante la sesión. */ } return next; })}
        favoriteViews={alertPreferences.favoriteViews}
      />
      <div className="app-main">
        <Topbar
          openMenu={() => setSidebarOpen(true)}
          onNewInvoice={() => setShowNewInvoice(true)}
          onLogout={() => execute(logout, () => undefined)}
          search={search}
          contextLabel={pageMetadata.title}
          onSearch={setSearch}
          searchWorkspace={store.searchWorkspace}
          notifications={workspaceNotifications.filter((notification) =>
            (notification.kind !== "promise" || alertPreferences.promiseAlerts !== false) &&
            (notification.kind !== "invoice" || alertPreferences.overdueAlerts !== false))}
          commands={workspaceCommands}
          onNotificationState={async (id, state) => {
            if (id.startsWith("local:")) return;
            await store.setNotificationState(id, state);
          }}
          onSelectResult={(result: WorkspaceSearchResult) => {
            const entityId = result.key.replace(/^[^:]+:/u, "");
            if (result.kind === "client") {
              navigate(`/clientes/${entityId}`);
              return;
            }
            const peekKind = result.kind === "invoice" || result.kind === "order"
              ? result.kind : undefined;
            if (peekKind) {
              window.setTimeout(() => openWorkspacePeek({ kind: peekKind, id: entityId }), 80);
            }
            const path = result.kind === "invoice" ? "/cartera" : "/comercial";
            const parameters = new URLSearchParams({
              q: result.title,
              focus: entityId,
            });
            navigate(`${path}?${parameters.toString()}`);
          }}
        />
        <main>
          {runtime === "local" && <DemoSafetyBanner />}
          {workspaceError && (
            <div className="import-result warning" role="alert">
              <span>{workspaceError}</span>
              <button
                className="outline-action"
                onClick={() =>
                  execute(store.refreshWorkspace, () =>
                    setToast("Espacio actualizado."),
                  )
                }
              >
                Reintentar
              </button>
            </div>
          )}
          <WorkspacePageHeading
            dateHeading={dateHeading}
            metadata={pageMetadata}
            routeStatus={routeStatus}
            userName={user.name}
            view={view}
            onImport={() => setShowImport(true)}
            updatedAt={store.portfolioSummary?.computedAt}
          />

          <WorkspaceViews
            view={view}
            routeStatus={routeStatus}
            settingsSection={settingsSection}
            store={store}
            search={routedSearch}
            status={status}
            onSearch={setSearch}
            onStatus={setStatus}
            onPayment={setPaymentInvoiceId}
            onPromise={setPromiseInvoiceId}
            onBulkPayment={scheduleBulkPayment}
            onEvaluation={async (evaluation) => {
              try {
                const decision = await addEvaluation(evaluation);
                setToast("Evaluación de crédito registrada.");
                return decision;
              } catch (cause) {
                const error = toApplicationError(
                  cause,
                  "No se pudo evaluar el crédito.",
                );
                const presentation = applicationErrorPresentation(error);
                emitOperationFailure({
                  capability: view,
                  code: error.code,
                  operationId: error.operationId,
                  retriable: error.retriable,
                });
                setToast(`${presentation.message} Ref. ${presentation.reference}`);
                throw cause;
              }
            }}
            onNavigate={setView}
            onNavigateSettings={setSettingsSection}
            onReset={() =>
              execute(
                resetDemo,
                () => setToast("Datos del piloto restablecidos."),
              )
            }
          />
        </main>
      </div>
      <MobileNavigation
        view={view}
        items={runtimeNavigation}
        onNavigate={setView}
        onMore={() => setSidebarOpen(true)}
        preferredViews={alertPreferences.mobileViews}
      />
      <MobileQuickActions onNewInvoice={() => setShowNewInvoice(true)}
        onImport={() => setShowImport(true)} onPriorities={() => setView("operations")} />
      <WorkspaceTour role={user.role} />
      <WorkspacePeekPanel store={store} />
      {pendingBulkPayment && <DeferredPaymentToast
        count={pendingBulkPayment.invoiceIds.length} onUndo={undoBulkPayment} />}

      <WorkspaceModalLayer store={store} showNewInvoice={showNewInvoice}
        setShowNewInvoice={setShowNewInvoice} showImport={showImport}
        setShowImport={setShowImport} paymentInvoiceId={paymentInvoiceId}
        setPaymentInvoiceId={setPaymentInvoiceId} promiseInvoiceId={promiseInvoiceId}
        setPromiseInvoiceId={setPromiseInvoiceId} toast={toast} setToast={setToast}
        setView={setView} execute={execute} />
    </div>
  );
}
