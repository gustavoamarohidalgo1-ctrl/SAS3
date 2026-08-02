import { Check, Clock3, MessageCircle } from "lucide-react";
import { daysFromDue, outstanding } from "../../../domain/portfolio";
import type { Client, Invoice } from "../../../domain/models";
import { formatMoney } from "../../../shared/lib/formatters";

export function CollectionPriorityRow({
  client,
  invoice,
  index,
  today,
  markPaid,
  addPromise,
}: {
  client: Client;
  invoice: Invoice;
  index: number;
  today: string;
  markPaid: (id: string) => void;
  addPromise: (id: string) => void;
}) {
  return (
    <div className="focus-item">
      <span className="priority-index">0{index + 1}</span>
      <div className="focus-main">
        <strong>{client.name}</strong>
        <span>
          {invoice.number} · {daysFromDue(invoice.dueAt, today)} días vencida
        </span>
      </div>
      <div className="focus-amount">
        {formatMoney(outstanding(invoice), invoice.currency)}
      </div>
      <button
        className="whatsapp-button"
        title="Copiar teléfono para contacto autorizado"
        disabled={!client.phone || client.doNotContact}
        onClick={() => void navigator.clipboard?.writeText(client.phone)}
      >
        <MessageCircle size={17} />
      </button>
      <button
        className="promise-button"
        title="Registrar promesa de pago"
        onClick={() => addPromise(invoice.id)}
      >
        <Clock3 size={17} />
      </button>
      <button
        className="check-button"
        title="Marcar como pagada"
        onClick={() => markPaid(invoice.id)}
      >
        <Check size={17} />
      </button>
    </div>
  );
}
