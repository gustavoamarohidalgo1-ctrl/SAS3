import { Fragment, useState } from "react";
import {
  Check,
  Clock3,
  Columns3,
  Copy,
  CreditCard,
  Download,
  FileText,
  ListFilter,
  Printer,
  Search,
  XCircle,
} from "lucide-react";
import { daysFromDue, outstanding } from "../../domain/portfolio";
import {
  formatDate,
  invoiceStatusLabel,
  formatMoney,
} from "../../shared/lib/formatters";
import type {
  Client,
  Invoice,
  InvoiceStatus,
  PaymentMethod,
  Payment,
  PaymentPromise,
} from "../../domain/models";
import type { PortfolioWindow } from "../../domain/contracts/WorkspaceGateway";
import { useInvoiceAuthorizationCapability } from "../../application/providers/CobraClaroCapabilities";
import { can } from "../../modules/identity/domain/permissions";
import { CancelInvoiceForm } from "./CancelInvoiceForm";
import { BulkPaymentModal } from "./modals/BulkPaymentModal";
import { downloadInvoiceCsv, printInvoiceReport } from "./invoiceTableTools";
import { useInvoiceTablePreferences } from "./useInvoiceTablePreferences";
import { SavedPortfolioViews, type InvoiceSort } from "./SavedPortfolioViews";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";
import { InvoiceHistoryPanel } from "./InvoiceHistoryPanel";
import { ProductState } from "../../shared/components/ProductUI";

export type InvoiceFilter = "all" | InvoiceStatus | "overdue";

function StatusBadge({
  invoice,
  today,
}: {
  invoice: Invoice;
  today: string;
}) {
  const delay = daysFromDue(invoice.dueAt, today);
  let className = "upcoming";
  if (invoice.status === "paid") className = "paid";
  else if (invoice.status === "cancelled") className = "disabled";
  else if (invoice.status === "promised") className = "promised";
  else if (delay > 30) className = "critical";
  else if (delay > 0) className = "overdue";
  return (
    <span className={`status-badge ${className}`}>
      {invoiceStatusLabel(invoice, today)}
    </span>
  );
}

// Orchestrates independently tested filtering, authorization and modal flows.
// eslint-disable-next-line complexity
export function InvoiceTable({
  clients,
  invoices,
  search,
  status,
  onSearch,
  onStatus,
  markPaid,
  addPromise,
  limit,
  today,
  locale,
  taxIdLabel,
  portfolioWindow,
  onBulkPayment,
  payments = [],
  promises = [],
}: {
  clients: Client[];
  invoices: Invoice[];
  search: string;
  status: InvoiceFilter;
  onSearch: (value: string) => void;
  onStatus: (value: InvoiceFilter) => void;
  markPaid: (id: string) => void;
  addPromise: (id: string) => void;
  limit?: number;
  today: string;
  locale: string;
  taxIdLabel: string;
  portfolioWindow?: PortfolioWindow;
  onBulkPayment?: (
    invoiceIds: string[],
    method: PaymentMethod,
    reference: string,
  ) => Promise<void>;
  payments?: Payment[];
  promises?: PaymentPromise[];
}) {
  const { user, cancelInvoice } = useInvoiceAuthorizationCapability();
  const [cancellingId, setCancellingId] = useState<string>();
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [showBulkPayment, setShowBulkPayment] = useState(false);
  const [historyInvoice, setHistoryInvoice] = useState<Invoice>();
  const invoiceSortKey = scopedStorageKey("cobraclaro:invoice-sort", usePersistenceScope());
  const [sort, setSort] = useState<InvoiceSort>(() =>
    (window.localStorage?.getItem(invoiceSortKey) as InvoiceSort | null) ?? "due",
  );
  const [columns, setColumns, density, setDensity] = useInvoiceTablePreferences();
  const [groupByClient, setGroupByClient] = useState(false);
  const [minAmount, setMinAmount] = useState(0);
  const [riskFilter, setRiskFilter] = useState<"all" | Client["risk"]>("all");
  const mayCancel = Boolean(user && can(user.role, "invoice:cancel"));
  const filtered = invoices
    .filter((invoice) => {
      const client = clients.find((item) => item.id === invoice.clientId)!;
      const matchesText = `${client.name} ${client.ruc} ${invoice.number}`
        .toLowerCase()
        .includes(search.toLowerCase());
      const matchesStatus =
        status === "all" ||
        invoice.status === status ||
        (status === "overdue" &&
          invoice.status !== "paid" &&
          invoice.status !== "cancelled" &&
          daysFromDue(invoice.dueAt, today) > 0);
      const matchesRisk = riskFilter === "all" || client.risk === riskFilter;
      return matchesText && matchesStatus && matchesRisk && outstanding(invoice) >= minAmount;
    })
    .sort((left, right) => {
      if (limit) return 0;
      if (groupByClient) {
        const leftName = clients.find((item) => item.id === left.clientId)?.name ?? "";
        const rightName = clients.find((item) => item.id === right.clientId)?.name ?? "";
        const grouped = leftName.localeCompare(rightName);
        if (grouped) return grouped;
      }
      if (sort === "amount-desc") return outstanding(right) - outstanding(left);
      if (sort === "delay-desc") return daysFromDue(right.dueAt, today) - daysFromDue(left.dueAt, today);
      if (sort === "client") {
        const leftName = clients.find((item) => item.id === left.clientId)?.name ?? "";
        const rightName = clients.find((item) => item.id === right.clientId)?.name ?? "";
        return leftName.localeCompare(rightName);
      }
      return left.dueAt.localeCompare(right.dueAt);
    })
    .slice(0, limit);
  const selectedInvoices = filtered.filter((invoice) => selected.has(invoice.id));
  const payableInvoices = selectedInvoices.filter((invoice) =>
    !["paid", "cancelled"].includes(invoice.status),
  );
  const allVisibleSelected = filtered.length > 0 && filtered.every((invoice) =>
    selected.has(invoice.id),
  );

  const toggleAll = () => setSelected((current) => {
    const next = new Set(current);
    filtered.forEach((invoice) => {
      if (allVisibleSelected) next.delete(invoice.id);
      else next.add(invoice.id);
    });
    return next;
  });

  return (
    <section className="panel table-panel">
      <div className="table-toolbar">
        <div>
          <span className="eyebrow">MOVIMIENTOS RECIENTES</span>
          <h2>{limit ? "Facturas por gestionar" : "Cartera completa"}</h2>
        </div>
        <div className="table-controls">
          <label className="table-search">
            <Search size={16} />
            <input
              aria-label="Buscar facturas"
              value={search}
              onChange={(event) => onSearch(event.target.value)}
              placeholder="Buscar..."
            />
          </label>
          <select
            className="status-filter"
            aria-label="Filtrar facturas por estado"
            value={status}
            onChange={(event) =>
              onStatus(event.target.value as InvoiceFilter)
            }
          >
            <option value="all">Todos los estados</option>
            <option value="overdue">Vencidas</option>
            <option value="promised">Con promesa</option>
            <option value="pending">Pendientes</option>
            <option value="paid">Pagadas</option>
            <option value="cancelled">Anuladas</option>
          </select>
          {!limit && (
            <select className="status-filter" aria-label="Ordenar facturas" value={sort}
              onChange={(event) => {
                const next = event.target.value as InvoiceSort;
                setSort(next);
                try { window.localStorage?.setItem(invoiceSortKey, next); }
                catch { /* La selección sigue activa en memoria. */ }
              }}>
              <option value="due">Vencimiento próximo</option>
              <option value="delay-desc">Mayor atraso</option>
              <option value="amount-desc">Mayor saldo</option>
              <option value="client">Cliente A–Z</option>
            </select>
          )}
          {!limit && <SavedPortfolioViews current={{ search, status, sort, columns,
            minAmount, risk: riskFilter }}
            onApply={(view) => {
              onSearch(view.search); onStatus(view.status as InvoiceFilter);
              setSort(view.sort); setColumns(view.columns);
              setMinAmount(view.minAmount ?? 0);
              setRiskFilter(view.risk ?? "all");
            }} />}
          {!limit && <details className="table-columns">
            <summary><ListFilter size={15} /> Filtros avanzados</summary>
            <div>
              <label>Saldo mínimo<input aria-label="Saldo mínimo" type="number" min="0"
                value={minAmount} onChange={(event) => setMinAmount(Math.max(0, Number(event.target.value)))} /></label>
              <label>Riesgo<select aria-label="Filtrar por riesgo" value={riskFilter}
                onChange={(event) => setRiskFilter(event.target.value as typeof riskFilter)}>
                <option value="all">Todos</option><option value="healthy">Saludable</option>
                <option value="watch">Atención</option><option value="critical">Crítico</option>
              </select></label>
            </div>
          </details>}
          {!limit && (
            <details className="table-columns">
              <summary><Columns3 size={15} /> Columnas</summary>
              <div>
                {Object.entries({ client: "Cliente", invoice: "Factura", due: "Vencimiento", status: "Estado", amount: "Monto" })
                  .map(([key, label]) => (
                    <label key={key}>
                      <input type="checkbox" checked={columns[key as keyof typeof columns]}
                        onChange={(event) => setColumns({
                          ...columns,
                          [key]: event.target.checked,
                        })} />
                      {label}
                    </label>
                  ))}
              </div>
            </details>
          )}
          {!limit && <select className="status-filter" aria-label="Densidad de tabla"
            value={density} onChange={(event) => setDensity(event.target.value as typeof density)}>
            <option value="comfortable">Vista cómoda</option>
            <option value="compact">Vista compacta</option>
          </select>}
          {!limit && <button className={`table-group-toggle ${groupByClient ? "active" : ""}`}
            aria-pressed={groupByClient} onClick={() => setGroupByClient((value) => !value)}>
            Agrupar cliente
          </button>}
        </div>
      </div>
      {!limit && (
        <div className={`bulk-toolbar ${selectedInvoices.length ? "active" : ""}`} aria-live="polite">
          <strong>{selectedInvoices.length ? `${selectedInvoices.length} seleccionadas` : `${filtered.length} resultados`}</strong>
          <div>
            <button disabled={!selectedInvoices.length} onClick={() => void navigator.clipboard?.writeText(
              selectedInvoices.map((invoice) => invoice.number).join("\n"),
            )}><Copy size={15} /> Copiar</button>
            <button onClick={() => downloadInvoiceCsv(
              selectedInvoices.length ? selectedInvoices : filtered,
              clients,
            )}><Download size={15} /> CSV</button>
            <button onClick={printInvoiceReport}><Printer size={15} /> PDF</button>
            {onBulkPayment && (
              <button className="bulk-primary" disabled={!payableInvoices.length}
                onClick={() => setShowBulkPayment(true)}>
                <CreditCard size={15} /> Registrar pagos ({payableInvoices.length})
              </button>
            )}
          </div>
        </div>
      )}
      <div className={`table-scroll table-density-${density}`}>
        <table>
          <thead>
            <tr>
              {!limit && <th className="selection-cell"><input type="checkbox"
                aria-label="Seleccionar todas las facturas visibles"
                checked={allVisibleSelected} onChange={toggleAll} /></th>}
              {columns.client && <th>Cliente</th>}
              {columns.invoice && <th>Factura</th>}
              {columns.due && <th>Vencimiento</th>}
              {columns.status && <th>Estado</th>}
              {columns.amount && <th className="align-right">Monto</th>}
              <th />
            </tr>
          </thead>
          <tbody>
            {filtered.map((invoice, index) => {
              const client = clients.find(
                (item) => item.id === invoice.clientId,
              )!;
              const previousClientId = filtered[index - 1]?.clientId;
              return (
                <Fragment key={invoice.id}>
                {groupByClient && previousClientId !== invoice.clientId && <tr className="table-client-group">
                  <th colSpan={2 + Object.values(columns).filter(Boolean).length}>
                    {client.name}<span>{client.ruc}</span>
                  </th>
                </tr>}
                <tr>
                  {!limit && <td className="selection-cell"><input type="checkbox"
                    aria-label={`Seleccionar factura ${invoice.number}`}
                    checked={selected.has(invoice.id)} onChange={() => setSelected((current) => {
                      const next = new Set(current);
                      if (next.has(invoice.id)) next.delete(invoice.id); else next.add(invoice.id);
                      return next;
                    })} /></td>}
                  {columns.client && <td data-label="Cliente">
                    <div className="client-cell">
                      <span>{client.name.slice(0, 2).toUpperCase()}</span>
                      <div>
                        <strong>{client.name}</strong>
                        <small>{taxIdLabel} {client.ruc}</small>
                      </div>
                    </div>
                  </td>}
                  {columns.invoice && <td data-label="Factura">
                    <button className="invoice-number invoice-history-trigger"
                      onClick={() => setHistoryInvoice(invoice)}>{invoice.number}</button>
                  </td>}
                  {columns.due && <td data-label="Vencimiento">{formatDate(invoice.dueAt, locale)}</td>}
                  {columns.status && <td data-label="Estado">
                    <StatusBadge invoice={invoice} today={today} />
                  </td>}
                  {columns.amount && <td data-label="Monto" className="align-right amount-cell">
                    {formatMoney(outstanding(invoice), invoice.currency)}
                  </td>}
                  <td className="invoice-row-actions">
                    {!["paid", "cancelled"].includes(invoice.status) ? (
                      <div className="row-actions">
                        <button
                          className="row-action"
                          onClick={() => addPromise(invoice.id)}
                          title="Registrar promesa"
                          aria-label={`Registrar promesa para ${invoice.number}`}
                        >
                          <Clock3 size={16} />
                        </button>
                        <button
                          className="row-action"
                          onClick={() => markPaid(invoice.id)}
                          title="Registrar pago"
                          aria-label={`Registrar pago para ${invoice.number}`}
                        >
                          <Check size={16} />
                        </button>
                        {mayCancel && (
                          <button
                            className="row-action"
                            onClick={() => setCancellingId(invoice.id)}
                            title="Anular factura"
                            aria-label={`Anular factura ${invoice.number}`}
                          >
                            <XCircle size={16} />
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="paid-check">
                        <Check size={16} />
                      </span>
                    )}
                  </td>
                </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <ProductState icon={FileText} title="No encontramos facturas"
            detail="Prueba con otra búsqueda o filtro."
            action={(search || status !== "all") && <button className="secondary-button" onClick={() => {
              onSearch(""); onStatus("all");
            }}>Limpiar filtros</button>} />
        )}
      </div>
      {cancellingId && (
        <CancelInvoiceForm
          invoiceNumber={
            invoices.find((invoice) => invoice.id === cancellingId)?.number ?? ""
          }
          busy={cancelBusy}
          onCancel={() => setCancellingId(undefined)}
          onConfirm={async (reason) => {
            setCancelBusy(true);
            setCancelError("");
            try {
              await cancelInvoice(cancellingId, reason);
              setCancellingId(undefined);
            } catch (cause) {
              setCancelError(
                cause instanceof Error
                  ? cause.message
                  : "No se pudo anular la factura.",
              );
            } finally {
              setCancelBusy(false);
            }
          }}
        />
      )}
      {cancelError && <p className="form-error" role="alert">{cancelError}</p>}
      {showBulkPayment && (
        <BulkPaymentModal clients={clients} invoices={payableInvoices}
          onClose={() => setShowBulkPayment(false)}
          onSubmit={async (method, reference) => {
            await onBulkPayment?.(payableInvoices.map((invoice) => invoice.id), method, reference);
            setShowBulkPayment(false);
            setSelected(new Set());
          }} />
      )}
      {historyInvoice && <InvoiceHistoryPanel invoice={historyInvoice}
        client={clients.find((item) => item.id === historyInvoice.clientId)!}
        payments={payments} promises={promises} locale={locale}
        onClose={() => setHistoryInvoice(undefined)} />}
      {!limit && <header className="portfolio-print-header">
        <strong>CobraClaro</strong><span>Reporte profesional de cartera</span>
        <small>Filtro: {status} · {filtered.length} facturas · generado {new Date().toLocaleDateString(locale)}</small>
      </header>}
      {portfolioWindow?.openTruncated && !limit && (
        <p className="table-window-note">
          Vista operativa acotada a {portfolioWindow.openLimit} facturas abiertas.
          Los indicadores superiores incluyen la cartera completa.
        </p>
      )}
    </section>
  );
}
