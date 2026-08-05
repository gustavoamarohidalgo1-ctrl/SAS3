import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  FileText,
  MessageCircle,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  X,
} from "lucide-react";
import type {
  ClientActivityItem,
  ClientActivityPage,
  ClientActivityPageQuery,
  ClientPortfolioItem,
} from "../../domain/contracts/WorkspaceGateway";
import type { Client } from "../../domain/models";
import { formatDate, formatMoney } from "../../shared/lib/formatters";
import { useAccessibleDialog } from "../../shared/hooks/useAccessibleDialog";

const activityIcons = {
  invoice: FileText,
  payment: CircleDollarSign,
  promise: Clock3,
  message: MessageCircle,
  dispute: ShieldCheck,
  task: CheckCircle2,
  credit_evaluation: ShieldCheck,
  commercial_event: ShoppingCart,
} as const;

function ActivityRow({
  item,
  locale,
}: {
  item: ClientActivityItem;
  locale: string;
}) {
  const Icon = activityIcons[item.kind];
  return (
    <li className="client-activity-item">
      <span className={`client-activity-icon ${item.kind}`}>
        <Icon size={16} />
      </span>
      <div>
        <strong>{item.title}</strong>
        <span>{item.detail}</span>
        <small>
          {formatDate(item.occurredAt.slice(0, 10), locale)}
          {item.status ? ` · ${item.status}` : ""}
        </small>
      </div>
      {item.amount !== undefined && item.currency && (
        <strong className="client-activity-amount">
          {formatMoney(item.amount, item.currency)}
        </strong>
      )}
    </li>
  );
}

export function ClientActivityPanel({
  client,
  portfolioItem,
  locale,
  loadPage,
  onClose,
}: {
  client: Client;
  portfolioItem?: ClientPortfolioItem;
  locale: string;
  loadPage: (query: ClientActivityPageQuery) => Promise<ClientActivityPage>;
  onClose: () => void;
}) {
  const [page, setPage] = useState<ClientActivityPage>();
  const [items, setItems] = useState<ClientActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLElement>(null);
  useAccessibleDialog(dialogRef, onClose);

  useEffect(() => {
    let active = true;
    void loadPage({ clientId: client.id, pageSize: 25 })
      .then((result) => {
        if (!active) return;
        setPage(result);
        setItems(result.items);
      })
      .catch((cause) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "No se pudo cargar la actividad.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [client.id, loadPage]);

  const loadMore = async () => {
    if (!page?.nextCursor) return;
    setLoading(true);
    setError("");
    try {
      const next = await loadPage({
        clientId: client.id,
        pageSize: 25,
        cursor: page.nextCursor,
      });
      setPage(next);
      setItems((current) => [...current, ...next.items]);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo cargar más actividad.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="modal-card client-activity-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="client-activity-title"
      >
        <div className="modal-heading">
          <div>
            <span className="eyebrow">HISTORIAL AUTORITATIVO</span>
            <h2 id="client-activity-title">{client.name}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Cerrar historial"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <div className="client-360-identity">
          <div className="large-avatar">{client.name.slice(0, 2)}</div>
          <dl>
            <div><dt>Contacto</dt><dd>{client.contact}</dd></div>
            <div><dt>Teléfono</dt><dd>{client.phone || "Sin registrar"}</dd></div>
            <div><dt>Correo</dt><dd>{client.email || "Sin registrar"}</dd></div>
            <div><dt>Responsable</dt><dd>{client.salesperson}</dd></div>
          </dl>
        </div>
        {portfolioItem && (
          <div className="client-360-metrics">
            <div>
              <span>Deuda actual</span>
              <strong>{formatMoney(
                portfolioItem.outstandingAmount,
                client.creditCurrency,
              )}</strong>
            </div>
            <div>
              <span>Crédito disponible</span>
              <strong>{formatMoney(
                portfolioItem.availableCredit,
                client.creditCurrency,
              )}</strong>
            </div>
            <div>
              <span>Facturas abiertas</span>
              <strong>{portfolioItem.openInvoiceCount}</strong>
            </div>
            <div>
              <span>Máximo atraso</span>
              <strong>{portfolioItem.worstDelayDays} días</strong>
            </div>
          </div>
        )}
        {portfolioItem && <div className={`client-risk-explanation ${portfolioItem.risk}`}>
          <ShieldCheck size={17} /><div><strong>¿Por qué este nivel de riesgo?</strong>
            <span>{portfolioItem.overdueInvoiceCount > 0
              ? `${portfolioItem.overdueInvoiceCount} facturas vencidas y atraso máximo de ${portfolioItem.worstDelayDays} días.`
              : "No registra facturas vencidas en la ventana actual."} {portfolioItem.outstandingAmount > client.creditLimit * .7
              ? "La deuda utiliza más del 70% de la línea de crédito."
              : "La utilización de crédito se mantiene bajo el umbral preventivo."}</span></div></div>}
        {portfolioItem && <div className="client-next-step">
          <span><Sparkles size={17} /></span>
          <div><small>SIGUIENTE MEJOR ACCIÓN</small>
            <strong>{portfolioItem.risk === "critical"
              ? "Contactar hoy y acordar una fecha verificable"
              : portfolioItem.risk === "watch"
                ? "Confirmar compromiso antes del próximo vencimiento"
                : "Mantener seguimiento preventivo"}</strong>
            <p>{portfolioItem.overdueInvoiceCount
              ? `Empieza por las ${portfolioItem.overdueInvoiceCount} facturas vencidas y registra el resultado.`
              : "No requiere intervención urgente; conserva el contacto preferido del cliente."}</p>
          </div>
        </div>}
        <div className="client-360-section-heading">
          <div>
            <span className="eyebrow">LÍNEA DE TIEMPO</span>
            <h3>Actividad reciente</h3>
          </div>
          <span className={`risk-pill ${portfolioItem?.risk ?? client.risk}`}>
            {portfolioItem?.risk === "critical"
              ? "Crítico"
              : portfolioItem?.risk === "watch"
                ? "Atención"
                : "Saludable"}
          </span>
        </div>
        {error && <p className="form-status error" role="alert">{error}</p>}
        <ol className="client-activity-list" aria-busy={loading}>
          {items.map((item) => (
            <ActivityRow key={item.key} item={item} locale={locale} />
          ))}
        </ol>
        {!items.length && !loading && !error && (
          <div className="empty-state">
            <Clock3 size={28} />
            <strong>Aún no hay actividad registrada</strong>
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Cerrar
          </button>
          {page?.hasMore && (
            <button
              type="button"
              className="primary-button"
              disabled={loading}
              onClick={() => void loadMore()}
            >
              {loading ? "Cargando…" : "Ver más"}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
