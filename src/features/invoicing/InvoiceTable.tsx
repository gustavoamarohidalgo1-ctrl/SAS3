import { useState } from "react";
import { Check, Clock3, FileText, Search, XCircle } from "lucide-react";
import { daysFromDue, outstanding } from "../../domain/portfolio";
import {
  formatDate,
  invoiceStatusLabel,
  formatMoney,
} from "../../shared/lib/formatters";
import type { Client, Invoice, InvoiceStatus } from "../../domain/models";
import type { PortfolioWindow } from "../../domain/contracts/WorkspaceGateway";
import { useInvoiceAuthorizationCapability } from "../../application/providers/CobraClaroCapabilities";
import { can } from "../../modules/identity/domain/permissions";
import { CancelInvoiceForm } from "./CancelInvoiceForm";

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
}) {
  const { user, cancelInvoice } = useInvoiceAuthorizationCapability();
  const [cancellingId, setCancellingId] = useState<string>();
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState("");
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
      return matchesText && matchesStatus;
    })
    .slice(0, limit);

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
        </div>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Cliente</th>
              <th>Factura</th>
              <th>Vencimiento</th>
              <th>Estado</th>
              <th className="align-right">Monto</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtered.map((invoice) => {
              const client = clients.find(
                (item) => item.id === invoice.clientId,
              )!;
              return (
                <tr key={invoice.id}>
                  <td>
                    <div className="client-cell">
                      <span>{client.name.slice(0, 2).toUpperCase()}</span>
                      <div>
                        <strong>{client.name}</strong>
                        <small>{taxIdLabel} {client.ruc}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <strong className="invoice-number">{invoice.number}</strong>
                  </td>
                  <td>{formatDate(invoice.dueAt, locale)}</td>
                  <td>
                    <StatusBadge invoice={invoice} today={today} />
                  </td>
                  <td className="align-right amount-cell">
                    {formatMoney(outstanding(invoice), invoice.currency)}
                  </td>
                  <td>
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
              );
            })}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <div className="empty-state">
            <FileText size={30} />
            <strong>No encontramos facturas</strong>
            <span>Prueba con otra búsqueda o filtro.</span>
          </div>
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
      {portfolioWindow?.openTruncated && !limit && (
        <p className="table-window-note">
          Vista operativa acotada a {portfolioWindow.openLimit} facturas abiertas.
          Los indicadores superiores incluyen la cartera completa.
        </p>
      )}
    </section>
  );
}
