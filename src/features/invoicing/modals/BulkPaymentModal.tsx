import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import type { Client, Invoice, PaymentMethod } from "../../../domain/models";
import { outstanding } from "../../../domain/portfolio";
import { formatMoney } from "../../../shared/lib/formatters";
import { useAccessibleDialog } from "../../../shared/hooks/useAccessibleDialog";

export function BulkPaymentModal({
  invoices,
  clients,
  onClose,
  onSubmit,
}: {
  invoices: Invoice[];
  clients: Client[];
  onClose: () => void;
  onSubmit: (method: PaymentMethod, reference: string) => Promise<void> | void;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [reference, setReference] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useAccessibleDialog(dialogRef, onClose);
  const currency = invoices[0]?.currency ?? "PEN";
  const total = invoices.reduce((sum, invoice) => sum + outstanding(invoice), 0);
  const names = new Set(invoices.map((invoice) =>
    clients.find((client) => client.id === invoice.clientId)?.name,
  )).size;

  return (
    <div className="modal-backdrop" role="presentation">
      <section ref={dialogRef} tabIndex={-1} className="modal-card bulk-payment-modal"
        role="dialog" aria-modal="true" aria-labelledby="bulk-payment-title">
        <div className="modal-heading">
          <div>
            <span className="eyebrow">TRANSACCIÓN MASIVA ATÓMICA</span>
            <h2 id="bulk-payment-title">Registrar pagos completos</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
        <div className="bulk-payment-summary">
          <CheckCircle2 size={22} />
          <div><strong>{invoices.length} facturas · {names} clientes</strong>
            <span>{formatMoney(total, currency)} por conciliar</span></div>
        </div>
        <label>Método
          <select value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
            <option value="transfer">Transferencia</option><option value="yape">Yape</option>
            <option value="plin">Plin</option><option value="cash">Efectivo</option>
            <option value="check">Cheque</option>
          </select>
        </label>
        <label>Referencia común
          <input value={reference} onChange={(event) => setReference(event.target.value)}
            placeholder="Operación, lote o conciliación" />
        </label>
        <label className="bulk-confirmation">
          <input type="checkbox" checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)} />
          <AlertTriangle size={18} />
          Confirmo que todas las facturas seleccionadas fueron pagadas en su totalidad.
        </label>
        <div className="modal-actions">
          <button className="ghost-button" onClick={onClose}>Cancelar</button>
          <button className="primary-button" disabled={!confirmed || busy}
            onClick={async () => {
              setBusy(true);
              try { await onSubmit(method, reference); } finally { setBusy(false); }
            }}>
            {busy ? "Registrando…" : `Registrar ${invoices.length} ${invoices.length === 1 ? "pago" : "pagos"}`}
          </button>
        </div>
      </section>
    </div>
  );
}
