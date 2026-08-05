import { useMemo } from "react";
import { BellRing, FileSearch, ShieldCheck } from "lucide-react";
import type { CobraClaroStore } from
  "../../application/providers/CobraClaroContext";
import { formatMoney } from "../../shared/lib/formatters";
import {
  buildReconciliationSuggestions,
  buildSalesMetrics,
} from "./commercialAnalysis";

type CommercialOperationsStore = Pick<
  CobraClaroStore,
  | "administrativeAudit"
  | "bankMovements"
  | "cancelPortfolioImport"
  | "clients"
  | "currency"
  | "downloadSecureDocument"
  | "importJobs"
  | "invoices"
  | "notifications"
  | "payments"
  | "region"
  | "reviewBankMovement"
  | "runtime"
  | "salesOrders"
  | "secureDocuments"
  | "setNotificationState"
  | "teamMembers"
>;

interface Props {
  store: CommercialOperationsStore;
  busy: string;
  run: (key: string, action: () => Promise<void>) => Promise<void>;
}

export function CommercialOperationsPanels({ store, busy, run }: Props) {
  const salesMetrics = useMemo(() => buildSalesMetrics({
    clients: store.clients,
    invoices: store.invoices,
    payments: store.payments,
    salesOrders: store.salesOrders,
    teamMembers: store.teamMembers,
  }), [
    store.clients,
    store.invoices,
    store.payments,
    store.salesOrders,
    store.teamMembers,
  ]);
  const reconciliationSuggestions = useMemo(
    () => buildReconciliationSuggestions(
      store.bankMovements,
      store.invoices,
    ),
    [store.bankMovements, store.invoices],
  );
  return (
    <>
      <section className="panel">
        <div className="advanced-heading"><div>
          <span className="eyebrow">NOTIFICACIONES</span>
          <h2>Alertas operativas</h2>
        </div><BellRing aria-hidden="true" /></div>
        <div className="commercial-list">
          {store.notifications.map((notification) => (
            <article key={notification.id}
              className={`commercial-alert ${notification.severity}`}>
              <div><strong>{notification.title}</strong>
                <small>{notification.detail}</small></div>
              <div className="privacy-actions">
                {!notification.readAt && (
                  <button onClick={() => void run(
                    `notification:${notification.id}`,
                    () => store.setNotificationState(notification.id, "read"),
                  )}>Marcar leída</button>
                )}
                <button onClick={() => void run(
                  `notification:${notification.id}`,
                  () => store.setNotificationState(notification.id, "dismiss"),
                )}>Descartar</button>
              </div>
            </article>
          ))}
          {!store.notifications.length && <p>Sin alertas pendientes.</p>}
        </div>
      </section>

      <section className="panel">
        <span className="eyebrow">RESULTADOS POR RESPONSABLE</span>
        <h2>Desempeño comercial</h2>
        <div className="commercial-list">
          {salesMetrics.map(({
            member, orders, approved, amount, recovered, portfolio,
          }) => (
            <article key={member.id}><div><strong>{member.name}</strong>
              <small>{approved} aprobados de {orders} ·{" "}
                {formatMoney(recovered, store.currency)} recuperado ·{" "}
                {formatMoney(portfolio, store.currency)} en cartera</small>
              </div>
              <strong>{formatMoney(amount, store.currency)}</strong>
            </article>
          ))}
          {!salesMetrics.length && <p>Aún no hay pedidos asignados.</p>}
        </div>
      </section>

      <section className="panel">
        <span className="eyebrow">CONCILIACIÓN ASISTIDA</span>
        <h2>Sugerencias con revisión humana</h2>
        <div className="commercial-list">
          {reconciliationSuggestions.map(({ movement, suggestion, invoice }) => (
            <article key={movement.id}><div><strong>{movement.reference}</strong>
              <small>Sugerencia: {invoice?.number}</small></div>
              <span className="status-pill">
                {suggestion?.confidence}% · {suggestion?.reason}
              </span>
              <button disabled={store.runtime !== "supabase" || Boolean(busy)}
                onClick={() => void run(`movement:${movement.id}`, async () => {
                  await store.reviewBankMovement(
                    movement.id, "reconcile", invoice?.id,
                  );
                })}>
                Revisar y conciliar
              </button>
            </article>
          ))}
          {!reconciliationSuggestions.length && <p>Sin sugerencias nuevas.</p>}
        </div>
      </section>

      <section className="panel">
        <div className="advanced-heading"><div>
          <span className="eyebrow">DOCUMENTOS E IMPORTACIONES</span>
          <h2>Procesos en segundo plano</h2>
        </div><FileSearch aria-hidden="true" /></div>
        <div className="commercial-list">
          {store.secureDocuments.map((document) => (
            <article key={document.id}><div>
              <strong>{document.fileName}</strong>
              <small>{document.status}
                {document.checksumSha256
                  ? ` · SHA-256 ${document.checksumSha256.slice(0, 12)}…`
                  : ""}
                {document.failureReason
                  ? ` · ${document.failureReason}`
                  : ""}
              </small></div>
              {document.status === "ready" && (
                <button type="button" onClick={() => void run(
                  `document:${document.id}`,
                  async () => {
                    const download =
                      await store.downloadSecureDocument(document.id);
                    const anchor = window.document.createElement("a");
                    anchor.href = download.url;
                    anchor.download = document.fileName;
                    anchor.rel = "noopener noreferrer";
                    anchor.click();
                  },
                )}>Descargar</button>
              )}
            </article>
          ))}
          {store.importJobs.map((job) => (
            <article key={job.id}><div>
              <strong>{job.fileName}</strong>
              <small>{job.status} · {job.importedRows} importadas ·{" "}
                {job.skippedRows} omitidas · {job.failedRows} fallidas
                {job.lastError ? ` · ${job.lastError}` : ""}</small>
              </div>
              <span>{job.processedRows}/{job.totalRows}</span>
              {["queued", "processing"].includes(job.status) && (
                <button onClick={() => void run(`import:${job.id}`, () =>
                  store.cancelPortfolioImport(
                    job.id,
                    "Cancelada por administración desde el centro comercial.",
                  )
                )}>Cancelar</button>
              )}
            </article>
          ))}
          {!store.secureDocuments.length && !store.importJobs.length &&
            <p>Sin procesos recientes.</p>}
        </div>
      </section>

      <section className="panel commercial-audit">
        <div className="advanced-heading"><div>
          <span className="eyebrow">AUDITORÍA ADMINISTRATIVA</span>
          <h2>Cambios recientes</h2>
        </div><ShieldCheck aria-hidden="true" /></div>
        <div className="commercial-list">
          {store.administrativeAudit.map((entry) => (
            <article key={entry.id}><div><strong>{entry.action}</strong>
              <small>{entry.actorName} · {entry.entityType} · {entry.entityId}</small></div>
              <time dateTime={entry.createdAt} title={new Date(entry.createdAt).toLocaleString(
                store.region.locale,
              )}>{new Date(entry.createdAt).toLocaleDateString(
                store.region.locale,
              )}</time></article>
          ))}
          {!store.administrativeAudit.length && (
            <p>Sin cambios administrativos registrados en este periodo.</p>
          )}
        </div>
      </section>
    </>
  );
}
