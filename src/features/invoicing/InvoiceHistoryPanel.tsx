import { useRef, useState } from "react";
import { Clock3, FileText, StickyNote, WalletCards, X } from "lucide-react";
import type { Client, Invoice, Payment, PaymentPromise } from "../../domain/models";
import { formatDate, formatMoney } from "../../shared/lib/formatters";
import { outstanding } from "../../domain/portfolio";
import { useAccessibleDialog } from "../../shared/hooks/useAccessibleDialog";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";

export function InvoiceHistoryPanel({ invoice, client, payments, promises, locale, onClose }: {
  invoice: Invoice;
  client: Client;
  payments: Payment[];
  promises: PaymentPromise[];
  locale: string;
  onClose: () => void;
}) {
  const noteKey = scopedStorageKey(
    `cobraclaro:invoice-note:${invoice.id}`,
    usePersistenceScope(),
  );
  const [note, setNote] = useState(() => window.localStorage?.getItem(noteKey) ?? "");
  const dialogRef = useRef<HTMLElement>(null);
  useAccessibleDialog(dialogRef, onClose);
  const events = [
    { id: "issued", date: invoice.issuedAt, title: "Factura emitida",
      detail: formatMoney(invoice.amount, invoice.currency), icon: FileText },
    ...payments.filter((item) => item.invoiceId === invoice.id).map((payment) => ({
      id: payment.id, date: payment.paidAt, title: "Pago registrado",
      detail: `${formatMoney(payment.amount, payment.currency)} · ${payment.method}${payment.reference ? ` · ${payment.reference}` : ""}`,
      icon: WalletCards,
    })),
    ...promises.filter((item) => item.invoiceId === invoice.id).map((promise) => ({
      id: promise.id, date: promise.createdAt, title: "Promesa registrada",
      detail: `${formatMoney(promise.promisedAmount, promise.currency)} para ${formatDate(promise.promisedFor, locale)} · ${promise.status}`,
      icon: Clock3,
    })),
  ].sort((left, right) => right.date.localeCompare(left.date));
  return <div className="modal-backdrop" role="presentation"><section ref={dialogRef}
    tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="invoice-history-title"
    className="modal-card invoice-history-panel">
    <div className="modal-heading"><div><span className="eyebrow">EXPEDIENTE DE FACTURA</span>
      <h2 id="invoice-history-title">{invoice.number}</h2><small>{client.name}</small></div>
      <button className="icon-button" aria-label="Cerrar historial de factura" onClick={onClose}><X size={18} /></button></div>
    <div className="invoice-history-summary"><div><span>Saldo</span>
      <strong>{formatMoney(outstanding(invoice), invoice.currency)}</strong></div>
      <div><span>Vencimiento</span><strong>{formatDate(invoice.dueAt, locale)}</strong></div></div>
    <ol className="invoice-timeline">{events.map((event) => <li key={event.id}>
      <span><event.icon size={15} /></span><div><strong>{event.title}</strong>
        <small>{event.detail}</small></div><time>{formatDate(event.date.slice(0, 10), locale)}</time></li>)}</ol>
    <label className="invoice-quick-note"><StickyNote size={16} /> Nota operativa privada
      <textarea value={note} onChange={(event) => {
        setNote(event.target.value);
        try { window.localStorage?.setItem(noteKey, event.target.value); }
        catch { /* La nota local es opcional. */ }
      }} placeholder="Contexto para la próxima gestión…" rows={3} />
      <small>Se guarda automáticamente en este dispositivo.</small></label>
  </section></div>;
}
