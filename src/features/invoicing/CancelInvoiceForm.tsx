import { useState } from "react";

export function CancelInvoiceForm({
  invoiceNumber,
  busy,
  onCancel,
  onConfirm,
}: {
  invoiceNumber: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  return (
    <form
      className="cancel-invoice-form"
      aria-label={`Anular factura ${invoiceNumber}`}
      onSubmit={(event) => {
        event.preventDefault();
        void onConfirm(reason);
      }}
    >
      <label>
        Motivo de anulación
        <input required minLength={3} maxLength={500} value={reason}
          onChange={(event) => setReason(event.target.value)} />
      </label>
      <button type="button" className="ghost-button" onClick={onCancel}>
        Volver
      </button>
      <button type="submit" className="primary-button" disabled={busy}>
        {busy ? "Anulando…" : "Confirmar anulación"}
      </button>
    </form>
  );
}
