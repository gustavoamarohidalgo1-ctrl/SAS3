import { useState } from "react";
import { Check, Upload, X } from "lucide-react";
import { useAppRouter } from "../../app/router";
import { useCobraClaro } from "../../application/providers/CobraClaroProvider";
import { formatMoney } from "../../shared/lib/formatters";
import { ImportModal } from "../invoicing/modals/ImportModal";
import { NewInvoiceModal } from "../invoicing/modals/NewInvoiceModal";
import { PaymentModal } from "../invoicing/modals/PaymentModal";
import { PromiseModal } from "../invoicing/modals/PromiseModal";
import type { InvoiceFilter } from "../invoicing/InvoiceTable";
import { LoginScreen, Sidebar, Topbar } from "./components/WorkspaceShell";
import { DemoSafetyBanner } from "./components/DemoSafetyBanner";
import { WorkspaceViews } from "./WorkspaceViews";
import {
  applicationErrorPresentation,
  toApplicationError,
} from "../../domain/errors/ApplicationError";
import { emitOperationFailure } from "../../app/telemetry/operationTelemetry";
import { executeWorkspaceAction } from "./executeWorkspaceAction";
import { resolveWorkspaceNavigation } from "./workspaceNavigation";
export default function WorkspaceApp() {
  const store = useCobraClaro();
  const {
    clients,
    invoices,
    currency,
    region,
    today,
    user,
    loading,
    workspaceError,
    runtime,
    subscription,
    login,
    logout,
    createInvoice,
    registerPayment,
    registerPromise,
    addEvaluation,
    importCsv,
    loadClientPage,
    resetDemo,
  } = store;
  const { pathname, search: routeSearch, navigate } = useAppRouter();
  const {
    items: runtimeNavigation,
    view,
    setView,
    pageMetadata,
  } = resolveWorkspaceNavigation(store.enabledCapabilities, pathname, navigate);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showNewInvoice, setShowNewInvoice] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [paymentInvoiceId, setPaymentInvoiceId] = useState<string>();
  const [promiseInvoiceId, setPromiseInvoiceId] = useState<string>();
  const [toast, setToast] = useState<string>();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<InvoiceFilter>("all");
  const routedSearch =
    view === "portfolio"
      ? (new URLSearchParams(routeSearch).get("q") ?? search)
      : search;

  const paymentInvoice = invoices.find((item) => item.id === paymentInvoiceId);
  const promiseInvoice = invoices.find((item) => item.id === promiseInvoiceId);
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
    <div className="app-shell">
      <Sidebar
        view={view}
        setView={setView}
        open={sidebarOpen}
        close={() => setSidebarOpen(false)}
        planName={subscription.planName}
        organizationName={user.organizationName}
        userName={user.name}
        userRole={user.role}
        navigationItems={runtimeNavigation}
      />
      <div className="app-main">
        <Topbar
          openMenu={() => setSidebarOpen(true)}
          onNewInvoice={() => setShowNewInvoice(true)}
          onLogout={() => execute(logout, () => undefined)}
          search={search} contextLabel={pageMetadata.title}
          onSearch={(value) => {
            setSearch(value);
            if (value) setView("portfolio");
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
          <div className="page-heading">
            <div>
              <p className="heading-date">{dateHeading}</p>
              <h1>
                {view === "dashboard"
                  ? `Buenos días, ${user.name.split(/\s+/u)[0]}`
                  : pageMetadata.title}
              </h1>
              <span>{pageMetadata.description}</span>
            </div>
            {view === "portfolio" && (
              <button
                className="secondary-button"
                onClick={() => setShowImport(true)}
              >
                <Upload size={17} /> Importar CSV
              </button>
            )}
          </div>

          <WorkspaceViews
            view={view}
            store={store}
            search={routedSearch}
            status={status}
            onSearch={setSearch}
            onStatus={setStatus}
            onPayment={setPaymentInvoiceId}
            onPromise={setPromiseInvoiceId}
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
            onReset={() =>
              execute(
                resetDemo,
                () => setToast("Datos del piloto restablecidos."),
              )
            }
          />
        </main>
      </div>

      {showNewInvoice && (
        <NewInvoiceModal
          clients={clients}
          currency={currency}
          loadClientPage={loadClientPage}
          onClose={() => setShowNewInvoice(false)}
          onCreate={(invoice) =>
            execute(
              () => createInvoice(invoice),
              () => {
                setShowNewInvoice(false);
                setView("portfolio");
                setToast("Factura guardada correctamente.");
              },
            )
          }
        />
      )}
      {showImport && (
        <ImportModal
          onClose={() => setShowImport(false)}
          onImport={async (csv) => {
            try {
              const result = await importCsv(csv);
              if (result.imported) {
                setToast(`${result.imported} facturas importadas.`);
              }
              return result;
            } catch (cause) {
              const message =
                cause instanceof Error
                  ? cause.message
                  : "No se pudo importar la cartera.";
              setToast(message);
              return { imported: 0, skipped: 0, errors: [message] };
            }
          }}
        />
      )}
      {paymentInvoice && (
        <PaymentModal
          invoice={paymentInvoice}
          client={clients.find((item) => item.id === paymentInvoice.clientId)!}
          onClose={() => setPaymentInvoiceId(undefined)}
          onSubmit={(amount, method, reference) =>
            execute(
              () =>
                registerPayment(
                  paymentInvoice.id,
                  amount,
                  method,
                  reference,
                ),
              () => {
                setPaymentInvoiceId(undefined);
                setToast(
                  `Pago de ${formatMoney(
                    amount,
                    paymentInvoice.currency,
                  )} registrado.`,
                );
              },
            )
          }
        />
      )}
      {promiseInvoice && (
        <PromiseModal
          invoice={promiseInvoice}
          client={clients.find((item) => item.id === promiseInvoice.clientId)!}
          onClose={() => setPromiseInvoiceId(undefined)}
          today={today}
          onSubmit={(date, amount, note) =>
            execute(
              () =>
                registerPromise(promiseInvoice.id, date, amount, note),
              () => {
                setPromiseInvoiceId(undefined);
                setToast("Promesa de pago registrada.");
              },
            )
          }
        />
      )}
      {toast && (
        <button
          className="toast"
          aria-live="polite"
          role="status"
          onClick={() => setToast(undefined)}
        >
          <Check size={17} />
          {toast}
          <X size={15} />
        </button>
      )}
    </div>
  );
}
