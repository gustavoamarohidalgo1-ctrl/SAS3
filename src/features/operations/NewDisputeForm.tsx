import { useState } from "react";
import type { Invoice, InvoiceDispute } from "../../domain/models";

export function NewDisputeForm({
  invoices,
  busy,
  onCancel,
  onSubmit,
}: {
  invoices: Invoice[];
  busy: boolean;
  onCancel: () => void;
  onSubmit: (
    invoiceId: string,
    reason: string,
    details: Pick<InvoiceDispute, "category" | "disputedAmount" | "dueAt">,
  ) => Promise<void>;
}) {
  const openInvoices = invoices.filter((invoice) =>
    ["pending", "promised"].includes(invoice.status),
  );
  const [invoiceId, setInvoiceId] = useState(openInvoices[0]?.id ?? "");
  const [reason, setReason] = useState("");
  const [category, setCategory] =
    useState<NonNullable<InvoiceDispute["category"]>>("other");
  const [disputedAmount, setDisputedAmount] = useState<number>();
  const [dueAt, setDueAt] = useState("");
  return (
    <form
      className="dispute-form"
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit(invoiceId, reason, {
          category,
          disputedAmount,
          dueAt: dueAt || undefined,
        });
      }}
    >
      <label>
        Factura
        <select
          required
          value={invoiceId}
          onChange={(event) => setInvoiceId(event.target.value)}
        >
          {openInvoices.map((invoice) => (
            <option key={invoice.id} value={invoice.id}>
              {invoice.number}
            </option>
          ))}
        </select>
      </label>
      <label>
        Categoría
        <select value={category}
          onChange={(event) =>
            setCategory(
              event.target.value as NonNullable<InvoiceDispute["category"]>,
            )
          }>
          <option value="amount">Importe</option>
          <option value="delivery">Entrega</option>
          <option value="document">Documento</option>
          <option value="tax">Impuesto</option>
          <option value="other">Otro</option>
        </select>
      </label>
      <label>
        Importe disputado
        <input type="number" min="0.01" step="0.01"
          value={disputedAmount ?? ""}
          onChange={(event) =>
            setDisputedAmount(
              event.target.value ? Number(event.target.value) : undefined,
            )
          } />
      </label>
      <label>
        Fecha objetivo
        <input type="date" value={dueAt}
          onChange={(event) => setDueAt(event.target.value)} />
      </label>
      <label>
        Motivo
        <textarea
          required
          minLength={3}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Describe la diferencia encontrada"
        />
      </label>
      <div className="modal-actions">
        <button type="button" className="ghost-button" onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="submit"
          className="primary-button"
          disabled={busy || !invoiceId}
        >
          {busy ? "Registrando…" : "Registrar disputa"}
        </button>
      </div>
    </form>
  );
}
