import { useRef, useState } from "react";
import { Check, ShieldCheck, X } from "lucide-react";
import { outstanding } from "../../../domain/portfolio";
import {
  currencyInputStep,
  formatMoney,
} from "../../../shared/lib/formatters";
import type {
  Client,
  Invoice,
  PaymentMethod,
} from "../../../domain/models";
import { useAccessibleDialog } from "../../../shared/hooks/useAccessibleDialog";

export function PaymentModal({
  invoice,
  client,
  onClose,
  onSubmit,
}: {
  invoice: Invoice;
  client: Client;
  onClose: () => void;
  onSubmit: (
    amount: number,
    method: PaymentMethod,
    reference?: string,
  ) => Promise<void>;
}) {
  const balance = outstanding(invoice);
  const [amount, setAmount] = useState(String(balance));
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [reference, setReference] = useState("");
  const dialogRef = useRef<HTMLFormElement>(null);
  useAccessibleDialog(dialogRef, onClose);

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        ref={dialogRef}
        tabIndex={-1}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-title"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={async (event) => {
          event.preventDefault();
          await onSubmit(Number(amount), method, reference);
        }}
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">REGISTRAR COBRO</span>
            <h2 id="payment-title">{invoice.number}</h2>
            <p className="modal-subtitle">
              {client.name} · Saldo{" "}
              {formatMoney(balance, invoice.currency)}
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Cerrar"
          >
            <X size={20} />
          </button>
        </div>
        <label>
          Monto recibido
          <input
            autoFocus
            required
            min="0.01"
            max={balance}
            step={currencyInputStep(invoice.currency)}
            type="number"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
        <label>
          Medio de pago
          <select
            value={method}
            onChange={(event) => setMethod(event.target.value as PaymentMethod)}
          >
            <option value="transfer">Transferencia</option>
            <option value="yape">Yape</option>
            <option value="plin">Plin</option>
            <option value="cash">Efectivo</option>
            <option value="check">Cheque</option>
          </select>
        </label>
        <label>
          Número de operación (opcional)
          <input
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder="Ej. BCP-894210"
          />
        </label>
        <div className="modal-note">
          <ShieldCheck size={17} />
          El pago quedará registrado en el historial. Si es parcial, la factura
          conservará el saldo restante.
        </div>
        <button type="submit" className="primary-button full-button">
          <Check size={18} /> Confirmar pago
        </button>
      </form>
    </div>
  );
}
