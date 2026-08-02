import { useState } from "react";
import { FileWarning, Plus } from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroPortfolio,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import type { InvoiceDispute } from "../../domain/models";
import { formatMoney } from "../../shared/lib/formatters";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { NewDisputeForm } from "./NewDisputeForm";

export function DisputesPanel() {
  const { invoices } = useCobraClaroPortfolio();
  const { runtime } = useCobraClaroSession();
  const { invoiceDisputes, createInvoiceDispute, updateInvoiceDispute,
    operationsWindow } = useCobraClaroOperations();
  const [busyId, setBusyId] = useState<string>();
  const [error, setError] = useState<string>();
  const [showForm, setShowForm] = useState(false);
  const [resolutions, setResolutions] = useState<Record<string, string>>({});
  const [localDisputes, setLocalDisputes] = usePersistentList<InvoiceDispute>(
    "cobraclaro-disputes",
    [],
  );
  const disputes = runtime === "supabase" ? invoiceDisputes : localDisputes;
  const execute = async (id: string, action: () => Promise<void>) => {
    setBusyId(id);
    setError(undefined);
    try {
      await action();
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "La operación no se completó.",
      );
      return false;
    } finally {
      setBusyId(undefined);
    }
  };
  return (
    <section className="panel advanced-panel">
      <div className="advanced-heading">
        <div>
          <span className="eyebrow">DISPUTAS</span>
          <h2>
            {runtime === "supabase"
              ? operationsWindow.openDisputeCount
              : disputes.length}{" "}
            incidencias de facturación
          </h2>
        </div>
        <FileWarning size={20} />
      </div>
      {disputes.map((dispute) => {
        const invoice = invoices.find((item) => item.id === dispute.invoiceId);
        return (
          <article className="dispute-item" key={dispute.id}>
            <div>
              <strong>{invoice?.number}</strong>
              <span>{dispute.reason}</span>
              <small>
                {dispute.category ?? "other"}
                {dispute.disputedAmount
                  ? ` · ${formatMoney(dispute.disputedAmount, invoice?.currency ?? "PEN")}`
                  : ""}
                {dispute.dueAt ? ` · objetivo ${dispute.dueAt.slice(0, 10)}` : ""}
              </small>
            </div>
            <input
              aria-label={`Resolución de ${invoice?.number ?? "disputa"}`}
              placeholder="Resolución al cerrar"
              value={resolutions[dispute.id] ?? dispute.resolution ?? ""}
              onChange={(event) =>
                setResolutions({
                  ...resolutions,
                  [dispute.id]: event.target.value,
                })
              }
            />
            <select
              value={dispute.status}
              disabled={busyId === dispute.id}
              onChange={(event) => {
                const status = event.target.value as InvoiceDispute["status"];
                if (runtime === "supabase") {
                  void execute(dispute.id, () =>
                    updateInvoiceDispute(
                      dispute.id,
                      status,
                      status === "resolved"
                        ? resolutions[dispute.id]
                        : undefined,
                    ),
                  );
                } else {
                  setLocalDisputes(
                    localDisputes.map((item) =>
                      item.id === dispute.id
                        ? {
                            ...item,
                            status,
                            resolution: resolutions[dispute.id],
                          }
                        : item,
                    ),
                  );
                }
              }}
            >
              <option value="open">Abierta</option>
              <option value="resolving">Resolviendo</option>
              <option value="resolved">Resuelta</option>
            </select>
          </article>
        );
      })}
      {operationsWindow.disputesTruncated && (
        <p className="table-window-note">
          Mostrando las 200 disputas abiertas más recientes.
        </p>
      )}
      <button className="outline-action" onClick={() => setShowForm(!showForm)}>
        <Plus size={16} /> Registrar disputa
      </button>
      {showForm && (
        <NewDisputeForm
          invoices={invoices}
          busy={busyId === "new-dispute"}
          onCancel={() => setShowForm(false)}
          onSubmit={async (invoiceId, reason, details) => {
            if (runtime === "supabase") {
              const saved = await execute("new-dispute", () =>
                createInvoiceDispute(invoiceId, reason, details),
              );
              if (!saved) return;
            } else {
              setLocalDisputes([
                ...localDisputes,
                {
                  id: crypto.randomUUID(),
                  invoiceId,
                  reason,
                  status: "open",
                  ...details,
                  createdAt: new Date().toISOString(),
                },
              ]);
            }
            setShowForm(false);
          }}
        />
      )}
      {error && <div className="import-result warning" role="alert">{error}</div>}
    </section>
  );
}
