import { useRef, useState } from "react";
import type { Client, CurrencyCode } from "../../domain/models";
import { useAccessibleDialog } from "../../shared/hooks/useAccessibleDialog";

export interface ClientDraft {
  id?: string;
  name: string;
  ruc: string;
  contact: string;
  phone: string;
  email?: string;
  creditLimit: number;
  creditCurrency: CurrencyCode;
  doNotContact?: boolean;
}

export function ClientForm({
  client,
  currency,
  taxIdLabel,
  busy,
  onCancel,
  onSave,
}: {
  client?: Client;
  currency: CurrencyCode;
  taxIdLabel: string;
  busy: boolean;
  onCancel: () => void;
  onSave: (client: ClientDraft) => void;
}) {
  const [draft, setDraft] = useState(() => ({
    id: client?.id,
    name: client?.name ?? "",
    ruc: client?.ruc ?? "",
    contact: client?.contact ?? "",
    phone: client?.phone ?? "",
    email: client?.email ?? "",
    creditLimit: client?.creditLimit ?? 0,
    creditCurrency: client?.creditCurrency ?? currency,
    doNotContact: client?.doNotContact ?? false,
  }));
  const formRef = useRef<HTMLFormElement>(null);
  useAccessibleDialog(formRef, onCancel);
  return (
    <form
      ref={formRef}
      className="client-form panel"
      aria-label={client ? "Editar cliente" : "Crear cliente"}
      tabIndex={-1}
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draft);
      }}
    >
      <label>
        Razón social
        <input required minLength={3} maxLength={160} value={draft.name}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
      </label>
      <label>
        {taxIdLabel}
        <input maxLength={100} value={draft.ruc}
          onChange={(event) => setDraft({ ...draft, ruc: event.target.value })} />
      </label>
      <label>
        Contacto
        <input maxLength={160} value={draft.contact}
          onChange={(event) => setDraft({ ...draft, contact: event.target.value })} />
      </label>
      <label>
        Teléfono
        <input type="tel" maxLength={40} value={draft.phone}
          onChange={(event) => setDraft({ ...draft, phone: event.target.value })} />
      </label>
      <label>
        Correo
        <input type="email" maxLength={254} value={draft.email}
          onChange={(event) => setDraft({ ...draft, email: event.target.value })} />
      </label>
      <label>
        Límite de crédito
        <input type="number" min="0" step="0.01" required
          value={draft.creditLimit}
          onChange={(event) =>
            setDraft({ ...draft, creditLimit: Number(event.target.value) })
          } />
      </label>
      <label className="client-consent">
        <input type="checkbox" checked={draft.doNotContact}
          onChange={(event) =>
            setDraft({ ...draft, doNotContact: event.target.checked })
          } />
        No contactar por canales automáticos
      </label>
      <div className="modal-actions">
        <button type="button" className="ghost-button" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="primary-button" disabled={busy}>
          {busy ? "Guardando…" : "Guardar cliente"}
        </button>
      </div>
    </form>
  );
}
