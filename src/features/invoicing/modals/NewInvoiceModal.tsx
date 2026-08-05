import { useEffect, useState } from "react";
import { Plus, Upload, X } from "lucide-react";
import type {
  ClientPage,
  ClientPageQuery,
} from "../../../domain/contracts/WorkspaceGateway";
import { currencyInputStep } from "../../../shared/lib/formatters";
import type {
  Client,
  CurrencyCode,
  Invoice,
} from "../../../domain/models";
import { useInvoiceDraftForm } from "./useInvoiceDraftForm";

export type NewInvoiceInput = Omit<
  Invoice,
  "id" | "status" | "issuedAt" | "outstandingAmount"
>;

export function NewInvoiceModal({
  clients,
  currency,
  loadClientPage,
  onClose,
  onCreate,
}: {
  clients: Client[];
  currency: CurrencyCode;
  loadClientPage: (query: ClientPageQuery) => Promise<ClientPage>;
  onClose: () => void;
  onCreate: (invoice: NewInvoiceInput) => Promise<void>;
}) {
  const { form, setForm, completedFields, clearDraft } = useInvoiceDraftForm(clients);
  const [clientSearch, setClientSearch] = useState("");
  const [clientChoices, setClientChoices] = useState(clients.slice(0, 24));
  const [clientLoading, setClientLoading] = useState(false);
  const [clientError, setClientError] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setClientLoading(true);
      setClientError("");
      void loadClientPage({
        search: clientSearch,
        pageSize: 24,
      })
        .then((page) => {
          const choices = page.items.map((item) => item.client);
          setClientChoices(choices);
          setForm((current) => ({
            ...current,
            clientId:
              choices.some((client) => client.id === current.clientId)
                ? current.clientId
                : (choices[0]?.id ?? ""),
          }));
        })
        .catch((cause) => {
          setClientError(
            cause instanceof Error
              ? cause.message
              : "No se pudo buscar clientes.",
          );
        })
        .finally(() => setClientLoading(false));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [clientSearch, loadClientPage, setForm]);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <form
        className="modal"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={async (event) => {
          event.preventDefault();
          await onCreate({
            number: form.number.trim(),
            clientId: form.clientId,
            dueAt: form.dueAt,
            amount: Number(form.amount),
            currency,
          });
          clearDraft();
        }}
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">NUEVO REGISTRO</span>
            <h2>Agregar factura</h2>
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
        <div className="form-progress" aria-label={`${completedFields} de 4 campos principales completados`}>
          <span style={{ width: `${completedFields * 25}%` }} />
          <small>{completedFields < 4 ? "Completa los datos principales" : "Lista para guardar"}</small>
        </div>
        <label>
          Número de factura
          <input
            required
            value={form.number}
            onChange={(event) =>
              setForm({ ...form, number: event.target.value })
            }
            placeholder="F001-00862"
          />
        </label>
        <label>
          Buscar cliente
          <input
            value={clientSearch}
            onChange={(event) => setClientSearch(event.target.value)}
            placeholder="Nombre o identificación fiscal"
          />
        </label>
        <label>
          Cliente {clientLoading ? "· consultando…" : ""}
          <select
            required
            value={form.clientId}
            onChange={(event) =>
              setForm({ ...form, clientId: event.target.value })
            }
          >
            {clientChoices.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </label>
        {clientError && <p className="field-error">{clientError}</p>}
        <div className="form-row">
          <label>
            Monto ({currency})
            <input
              required
              min="1"
              step={currencyInputStep(currency)}
              type="number"
              value={form.amount}
              onChange={(event) =>
                setForm({ ...form, amount: event.target.value })
              }
              placeholder="2500"
            />
          </label>
          <label>
            Vencimiento
            <input
              required
              type="date"
              value={form.dueAt}
              onChange={(event) =>
                setForm({ ...form, dueAt: event.target.value })
              }
            />
          </label>
        </div>
        <div className="modal-note">
          <Upload size={17} />
          También puedes importar varias facturas desde un archivo CSV.
        </div>
        <button type="submit" className="primary-button full-button">
          <Plus size={18} /> Guardar factura
        </button>
      </form>
    </div>
  );
}
