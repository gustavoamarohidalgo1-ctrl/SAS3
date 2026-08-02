import { useRef, useState } from "react";
import { Clock3, X } from "lucide-react";
import { outstanding } from "../../../domain/portfolio";
import { currencyInputStep } from "../../../shared/lib/formatters";
import type { Client, Invoice } from "../../../domain/models";
import { useAccessibleDialog } from "../../../shared/hooks/useAccessibleDialog";

export function PromiseModal({
  invoice,
  client,
  onClose,
  onSubmit,
  today,
}: {
  invoice: Invoice;
  client: Client;
  onClose: () => void;
  today: string;
  onSubmit: (
    date: string,
    amount: number,
    note?: string,
  ) => Promise<void>;
}) {
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState(String(outstanding(invoice)));
  const [note, setNote] = useState("");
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
        aria-labelledby="promise-title"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={async (event) => {
          event.preventDefault();
          await onSubmit(date, Number(amount), note);
        }}
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">COMPROMISO DE PAGO</span>
            <h2 id="promise-title">{client.name}</h2>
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
          Fecha comprometida
          <input
            autoFocus
            required
            min={today}
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </label>
        <label>
          Monto prometido
          <input
            required
            min="0.01"
            max={outstanding(invoice)}
            step={currencyInputStep(invoice.currency)}
            type="number"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
        <label>
          Nota
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Ej. Transferencia antes del mediodía"
          />
        </label>
        <button type="submit" className="primary-button full-button">
          <Clock3 size={18} /> Guardar promesa
        </button>
      </form>
    </div>
  );
}
