import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Landmark,
  LoaderCircle,
  RefreshCw,
  XCircle,
} from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroPortfolio,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import { outstanding } from "../../domain/portfolio";
import {
  suggestBankMatch,
  type BankMatchSuggestion,
} from "../../modules/reconciliation/application/suggestBankMatch";
import { formatMoney } from "../../shared/lib/formatters";

function suggestionLabel(suggestion?: BankMatchSuggestion): string {
  if (!suggestion) return "Sin coincidencia automática";
  if (suggestion.reason === "reference_and_exact_amount") {
    return "Referencia y monto exactos";
  }
  if (suggestion.reason === "reference_and_partial_amount") {
    return "Referencia exacta · pago parcial";
  }
  return "Único saldo con monto exacto";
}

export function AuthoritativeReconciliationView() {
  const { today } = useCobraClaroSession();
  const { clients, invoices } = useCobraClaroPortfolio();
  const { bankMovements, refreshWorkspace, reviewBankMovement,
    syncBankMovements } = useCobraClaroOperations();
  const [selectedInvoices, setSelectedInvoices] = useState<
    Record<string, string>
  >({});
  const [busyId, setBusyId] = useState<string>();
  const [error, setError] = useState("");
  const rows = useMemo(
    () =>
      bankMovements.map((movement) => ({
        movement,
        suggestion: suggestBankMatch(movement, invoices),
        eligibleInvoices: invoices.filter(
          (invoice) =>
            movement.direction === "credit" &&
            ["pending", "promised"].includes(invoice.status) &&
            invoice.currency === movement.currency &&
            movement.amount <= outstanding(invoice),
        ),
      })),
    [bankMovements, invoices],
  );

  async function run(
    id: string,
    operation: () => Promise<unknown>,
  ): Promise<void> {
    setBusyId(id);
    setError("");
    try {
      await operation();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo completar la operación bancaria.",
      );
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <section className="panel reconciliation-panel">
      <div className="advanced-heading">
        <div>
          <span className="eyebrow">CONCILIACIÓN AUTORITATIVA</span>
          <h2>{rows.length} movimientos requieren revisión</h2>
        </div>
        <div className="tax-review-heading-actions">
          <button
            className="tax-refresh-button"
            disabled={Boolean(busyId)}
            onClick={() =>
              void run("sync", async () => {
                const result = await syncBankMovements(
                  `${today.slice(0, 8)}01`,
                  today,
                );
                window.alert(
                  `Sincronización bancaria encolada: ${result.jobId.slice(0, 8)}.`,
                );
              })
            }
          >
            <Landmark size={14} /> Sincronizar
          </button>
          <button
            className="tax-refresh-button"
            disabled={Boolean(busyId)}
            onClick={() => void run("refresh", refreshWorkspace)}
          >
            <RefreshCw
              className={busyId === "refresh" ? "spin" : ""}
              size={14}
            />
            Actualizar
          </button>
        </div>
      </div>
      {error && <p className="field-error tax-review-error">{error}</p>}
      <div className="match-list">
        {rows.map(({ movement, suggestion, eligibleInvoices }) => {
          const selectedInvoiceId =
            selectedInvoices[movement.id] ?? suggestion?.invoiceId ?? "";
          const selectedInvoice = invoices.find(
            (invoice) => invoice.id === selectedInvoiceId,
          );
          const selectedClient = clients.find(
            (client) => client.id === selectedInvoice?.clientId,
          );
          const busy = busyId === movement.id;
          return (
            <article className="match-item bank-review-item" key={movement.id}>
              <div className="bank-movement-summary">
                <strong>
                  {formatMoney(movement.amount, movement.currency)}
                </strong>
                <span>
                  {movement.reference || "Sin referencia"} ·{" "}
                  {movement.occurredAt.slice(0, 10)}
                </span>
              </div>
              <div className="match-target">
                <span>
                  {suggestion ? `${suggestion.confidence}% · ` : ""}
                  {suggestionLabel(suggestion)}
                </span>
                <select
                  aria-label={`Factura para ${movement.reference}`}
                  disabled={movement.direction !== "credit" || busy}
                  value={selectedInvoiceId}
                  onChange={(event) =>
                    setSelectedInvoices((current) => ({
                      ...current,
                      [movement.id]: event.target.value,
                    }))
                  }
                >
                  <option value="">Seleccionar factura…</option>
                  {eligibleInvoices.map((invoice) => {
                    const client = clients.find(
                      (item) => item.id === invoice.clientId,
                    );
                    return (
                      <option value={invoice.id} key={invoice.id}>
                        {invoice.number} · {client?.name} ·{" "}
                        {formatMoney(
                          outstanding(invoice),
                          invoice.currency,
                        )}
                      </option>
                    );
                  })}
                </select>
                {selectedInvoice && (
                  <strong>
                    {selectedInvoice.number} · {selectedClient?.name}
                  </strong>
                )}
              </div>
              <div className="bank-review-actions">
                <button
                  className="tax-reject-button"
                  disabled={busy}
                  onClick={() => {
                    const reason = window.prompt(
                      "Motivo para ignorar el movimiento:",
                    );
                    const normalized = reason?.trim() ?? "";
                    if (normalized.length < 3 || normalized.length > 500) {
                      if (reason !== null) {
                        setError(
                          "El motivo debe tener entre 3 y 500 caracteres.",
                        );
                      }
                      return;
                    }
                    void run(movement.id, () =>
                      reviewBankMovement(
                        movement.id,
                        "ignore",
                        undefined,
                        normalized,
                      ),
                    );
                  }}
                >
                  <XCircle size={14} /> Ignorar
                </button>
                <button
                  className="tax-import-button"
                  disabled={
                    !selectedInvoiceId ||
                    movement.direction !== "credit" ||
                    busy
                  }
                  onClick={() =>
                    void run(movement.id, () =>
                      reviewBankMovement(
                        movement.id,
                        "reconcile",
                        selectedInvoiceId,
                      ),
                    )
                  }
                >
                  {busy ? (
                    <LoaderCircle className="spin" size={14} />
                  ) : (
                    <CheckCircle2 size={14} />
                  )}
                  Confirmar pago
                </button>
              </div>
            </article>
          );
        })}
        {!rows.length && (
          <div className="advanced-empty">
            <CheckCircle2 size={28} />
            <strong>Conciliación al día</strong>
            <span>Sincroniza o actualiza para consultar nuevos movimientos.</span>
          </div>
        )}
      </div>
    </section>
  );
}
