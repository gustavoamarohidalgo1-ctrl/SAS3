import { useState } from "react";
import { Landmark, Sparkles, Upload } from "lucide-react";
import {
  useCobraClaroPortfolio,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import {
  reconcileBankCsv,
  type CsvBankMovement,
} from "../../modules/reconciliation/application/reconcileBankCsv";
import { formatMoney } from "../../shared/lib/formatters";

export function LocalReconciliationDemo() {
  const { currency } = useCobraClaroSession();
  const { clients, invoices, registerPayment } = useCobraClaroPortfolio();
  const [content, setContent] = useState(
    "fecha,monto,referencia\n2026-07-27,14780,F001-00802\n2026-07-27,6380,Transferencia cliente",
  );
  const [movements, setMovements] = useState<CsvBankMovement[]>([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string>();

  return (
    <section className="panel reconciliation-panel">
      <div className="advanced-heading">
        <div>
          <span className="eyebrow">CONCILIACIÓN · DEMO LOCAL</span>
          <h2>Prueba el matching explicable con un CSV</h2>
        </div>
        <Landmark size={22} />
      </div>
      <div className="reconciliation-layout">
        <div>
          <label className="file-picker compact-picker">
            <Upload size={18} /> Cargar extracto bancario
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (file) setContent(await file.text());
              }}
            />
          </label>
          <textarea
            className="bank-preview"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            rows={8}
          />
          {error && <p className="field-error">{error}</p>}
          <button
            className="primary-button"
            onClick={() => {
              try {
                setMovements(reconcileBankCsv(content, invoices, currency));
                setError("");
              } catch (cause) {
                setError(
                  cause instanceof Error ? cause.message : "Archivo inválido.",
                );
              }
            }}
          >
            <Sparkles size={16} /> Buscar coincidencias
          </button>
        </div>
        <div className="match-list">
          {movements.map((movement) => {
            const invoice = invoices.find(
              (item) => item.id === movement.matchedInvoiceId,
            );
            const client = clients.find(
              (item) => item.id === invoice?.clientId,
            );
            return (
              <article className="match-item" key={movement.id}>
                <div>
                  <strong>
                    {formatMoney(movement.amount, movement.currency)}
                  </strong>
                  <span>{movement.reference || "Sin referencia"}</span>
                </div>
                {invoice ? (
                  <>
                    <div className="match-target">
                      <span>{movement.confidence}% coincidencia</span>
                      <strong>
                        {invoice.number} · {client?.name}
                      </strong>
                    </div>
                    <button
                      disabled={busyId === movement.id}
                      onClick={async () => {
                        setBusyId(movement.id);
                        setError("");
                        try {
                          await registerPayment(
                            invoice.id,
                            movement.amount,
                            "transfer",
                            movement.reference,
                          );
                          setMovements((current) =>
                            current.filter((item) => item.id !== movement.id),
                          );
                        } catch (cause) {
                          setError(
                            cause instanceof Error
                              ? cause.message
                              : "No se pudo registrar el pago.",
                          );
                        } finally {
                          setBusyId(undefined);
                        }
                      }}
                    >
                      Confirmar
                    </button>
                  </>
                ) : (
                  <span className="unmatched">Requiere revisión</span>
                )}
              </article>
            );
          })}
          {!movements.length && (
            <div className="advanced-empty">
              <Landmark size={28} />
              <strong>Sube un extracto</strong>
              <span>La demo no persiste movimientos bancarios.</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
