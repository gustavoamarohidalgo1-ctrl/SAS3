import {
  Archive,
  Clock3,
  MessageCircle,
  Pencil,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import type { ClientPortfolioItem } from "../../domain/contracts/WorkspaceGateway";
import { formatMoney } from "../../shared/lib/formatters";

export function ClientCard({
  item,
  taxIdLabel,
  mayManage,
  busy,
  onEdit,
  onArchive,
  onHistory,
  onConsent,
}: {
  item: ClientPortfolioItem;
  taxIdLabel: string;
  mayManage: boolean;
  busy: boolean;
  onEdit: () => void;
  onArchive: () => void;
  onHistory: () => void;
  onConsent?: () => void;
}) {
  const {
    client,
    outstandingAmount,
    availableCredit,
    openInvoiceCount,
    overdueInvoiceCount,
    worstDelayDays,
    risk,
  } = item;
  return (
    <article className="client-card">
      <div className="client-card-head">
        <div className="large-avatar">{client.name.slice(0, 2)}</div>
        <span className={`risk-pill ${risk}`}>
          {risk === "healthy"
            ? "Saludable"
            : risk === "watch"
              ? "Atención"
              : "Crítico"}
        </span>
      </div>
      <h3>{client.name}</h3>
      <p>{taxIdLabel} {client.ruc}</p>
      <div className="client-contact">
        <UserRound size={15} /> {client.contact}
      </div>
      <div className="client-card-data">
        <div>
          <span>Deuda actual</span>
          <strong>{formatMoney(outstandingAmount, client.creditCurrency)}</strong>
        </div>
        <div>
          <span>Crédito libre</span>
          <strong>{formatMoney(availableCredit, client.creditCurrency)}</strong>
        </div>
      </div>
      <progress
        className="limit-progress"
        aria-label="Uso del límite de crédito"
        max={Math.max(1, client.creditLimit)}
        value={client.creditLimit === 0
          ? 1
          : Math.min(client.creditLimit, outstandingAmount)}
      />
      <small className="client-financial-detail">
        {openInvoiceCount} abiertas · {overdueInvoiceCount} vencidas
        {worstDelayDays > 0 ? ` · atraso máximo ${worstDelayDays} días` : ""}
      </small>
      <small className="client-financial-detail">
        WhatsApp: {client.whatsappOptInAt
          ? "consentimiento vigente"
          : "sin consentimiento"}
      </small>
      <div className="client-primary-actions">
        <button
          className="client-message"
          disabled={!client.phone || client.doNotContact}
          onClick={() => void navigator.clipboard?.writeText(client.phone)}
          title="Copia el teléfono para iniciar una conversación autorizada"
        >
          <MessageCircle size={16} /> Copiar teléfono
        </button>
        <button
          type="button"
          className="client-message"
          onClick={onHistory}
        >
          <Clock3 size={16} /> Ver historial
        </button>
      </div>
      {mayManage && (
        <div className="client-admin-actions">
          {onConsent && (
            <button type="button" onClick={onConsent}>
              <ShieldCheck size={15} /> Consentimiento
            </button>
          )}
          <button type="button" onClick={onEdit}>
            <Pencil size={15} /> Editar
          </button>
          <button
            type="button"
            aria-label={`Archivar ${client.name}`}
            onClick={onArchive}
            disabled={busy || openInvoiceCount > 0}
            title={
              openInvoiceCount > 0
                ? "Primero resuelve sus facturas abiertas"
                : "Archivar cliente"
            }
          >
            <Archive size={15} />
          </button>
        </div>
      )}
    </article>
  );
}
