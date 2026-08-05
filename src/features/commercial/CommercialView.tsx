import { useEffect, useMemo, useState } from "react";
import {
  Search,
  ShoppingCart,
  UserRoundCheck,
} from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroPortfolio,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import { formatMoney } from "../../shared/lib/formatters";
import type { WorkspaceSearchResult } from "../../domain/models";
import { useAppRouter } from "../../app/router";
import { CommercialOperationsPanels } from "./CommercialOperationsPanels";

export function CommercialView() {
  const session = useCobraClaroSession();
  const portfolio = useCobraClaroPortfolio();
  const operations = useCobraClaroOperations();
  const store = useMemo(
    () => ({ ...session, ...portfolio, ...operations }),
    [session, portfolio, operations],
  );
  const { navigate, search: routeSearch } = useAppRouter();
  const [query, setQuery] = useState(
    () => new URLSearchParams(routeSearch).get("q") ?? "",
  );
  const [clientId, setClientId] = useState(store.clients[0]?.id ?? "");
  const [number, setNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [assignmentClientId, setAssignmentClientId] =
    useState(store.clients[0]?.id ?? "");
  const [salespersonId, setSalespersonId] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [searchResults, setSearchResults] =
    useState<WorkspaceSearchResult[]>([]);
  const [review, setReview] = useState<{
    orderId: string;
    decision: "approve" | "reject" | "fulfill" | "cancel";
  }>();
  const [rationale, setRationale] = useState("");
  const [fulfillmentInvoiceId, setFulfillmentInvoiceId] = useState("");
  const selectedClientId = clientId || store.clients[0]?.id || "";
  const selectedAssignmentClientId =
    assignmentClientId || store.clients[0]?.id || "";
  const normalizedQuery = query.trim().toLocaleLowerCase(store.region.locale);
  const focusId = new URLSearchParams(routeSearch).get("focus");
  useEffect(() => {
    if (!focusId) return;
    const target = document.getElementById(`commercial-result-${focusId}`);
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    target?.focus({ preventScroll: true });
  }, [focusId, store.salesOrders]);
  useEffect(() => {
    if (normalizedQuery.length < 2) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void store.searchWorkspace(normalizedQuery).then((results) => {
        if (active) setSearchResults(results);
      }).catch(() => {
        if (active) setSearchResults([]);
      });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [normalizedQuery, store]);

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setMessage("");
    try {
      await action();
      setMessage("Operación registrada y auditada.");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "La operación falló.");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="commercial-grid">
      <section className="panel commercial-search">
        <div className="advanced-heading">
          <div>
            <span className="eyebrow">BÚSQUEDA GLOBAL</span>
            <h2>Encuentra cualquier operación</h2>
          </div>
          <Search aria-hidden="true" />
        </div>
        <label className="table-search">
          <Search size={16} aria-hidden="true" />
          <input value={query} onChange={(event) => setQuery(event.target.value)}
            aria-label="Buscar operaciones comerciales"
            placeholder="Cliente, RUC, factura, pedido o auditoría…" />
        </label>
        {normalizedQuery.length >= 2 && (
          <ul className="global-search-results">
            {searchResults.map((result) => (
              <li key={result.key}>
                <button
                  className="global-search-result"
                  onClick={() => {
                    const path = result.kind === "client"
                      ? "/clientes"
                      : result.kind === "invoice" ? "/cartera" : "/comercial";
                    const parameters = new URLSearchParams({
                      q: result.title,
                      focus: result.key.replace(/^[^:]+:/u, ""),
                    });
                    navigate(`${path}?${parameters.toString()}`);
                  }}
                >
                  <span>{result.kind}</span>
                  <strong>{result.title}</strong>
                  <small>{result.detail}</small>
                </button>
              </li>
            ))}
            {!searchResults.length && <li role="status">Sin coincidencias.</li>}
          </ul>
        )}
      </section>

      <section className="panel">
        <div className="advanced-heading">
          <div>
            <span className="eyebrow">PEDIDOS Y APROBACIONES</span>
            <h2>Control comercial</h2>
          </div>
          <ShoppingCart aria-hidden="true" />
        </div>
        <form className="commercial-form" onSubmit={(event) => {
          event.preventDefault();
          void run("order", async () => {
            await store.createSalesOrder(
              selectedClientId,
              number,
              Number(amount),
            );
            setNumber("");
            setAmount("");
          });
        }}>
          <label>Cliente<select required value={selectedClientId}
            onChange={(event) => setClientId(event.target.value)}>
            {store.clients.map((client) => (
              <option key={client.id} value={client.id}>{client.name}</option>
            ))}
          </select></label>
          <label>Número<input required minLength={3} maxLength={80}
            value={number} onChange={(event) => setNumber(event.target.value)} />
          </label>
          <label>Importe<input required min="0.01" step="0.01" type="number"
            value={amount} onChange={(event) => setAmount(event.target.value)} />
          </label>
          <button className="primary-button"
            disabled={store.runtime !== "supabase" || busy === "order"}>
            Registrar pedido
          </button>
        </form>
        <div className="commercial-list">
          {store.salesOrders.map((order) => (
            <article
              key={order.id}
              id={`commercial-result-${order.id}`}
              tabIndex={-1}
            >
              <div><strong>{order.number}</strong><small>{order.status}</small></div>
              <strong>{formatMoney(order.amount, order.currency)}</strong>
              {order.status === "pending_approval" && (
                <div className="privacy-actions">
                  <button disabled={Boolean(busy)} onClick={() => {
                    setReview({ orderId: order.id, decision: "approve" });
                    setRationale("");
                  }}>Aprobar</button>
                  <button disabled={Boolean(busy)} onClick={() => {
                    setReview({ orderId: order.id, decision: "reject" });
                    setRationale("");
                  }}>Rechazar</button>
                </div>
              )}
              {order.status === "approved" && (
                <div className="privacy-actions">
                  <button disabled={Boolean(busy)} onClick={() => {
                    setReview({ orderId: order.id, decision: "fulfill" });
                    setFulfillmentInvoiceId("");
                    setRationale("");
                  }}>Vincular factura</button>
                  <button disabled={Boolean(busy)} onClick={() => {
                    setReview({ orderId: order.id, decision: "cancel" });
                    setRationale("");
                  }}>Cancelar pedido</button>
                </div>
              )}
            </article>
          ))}
        </div>
        {review && (
          <form className="commercial-review-form" onSubmit={(event) => {
            event.preventDefault();
            void run(review.orderId, async () => {
              if (review.decision === "approve" || review.decision === "reject") {
                await store.reviewSalesOrder(
                  review.orderId, review.decision, rationale,
                );
              } else {
                await store.transitionSalesOrder(
                  review.orderId,
                  review.decision === "fulfill" ? "fulfill" : "cancel",
                  rationale,
                  review.decision === "fulfill"
                    ? fulfillmentInvoiceId : undefined,
                );
              }
              setReview(undefined);
              setRationale("");
            });
          }}>
            <label>
              {review.decision === "approve"
                ? "Sustento de aprobación"
                : review.decision === "fulfill"
                ? "Sustento de facturación"
                : "Motivo de cierre o rechazo"}
              <textarea required minLength={10} maxLength={1000}
                value={rationale}
                onChange={(event) => setRationale(event.target.value)} />
            </label>
            {review.decision === "fulfill" && (
              <label>Factura vinculada<select required
                value={fulfillmentInvoiceId}
                onChange={(event) =>
                  setFulfillmentInvoiceId(event.target.value)}>
                <option value="">Seleccionar factura</option>
                {store.invoices.filter((invoice) => {
                  const order = store.salesOrders.find(
                    (item) => item.id === review.orderId,
                  );
                  return order && invoice.clientId === order.clientId &&
                    invoice.currency === order.currency &&
                    invoice.status !== "cancelled" &&
                    Math.abs(invoice.amount - order.amount) <= 0.01;
                }).map((invoice) => (
                  <option key={invoice.id} value={invoice.id}>
                    {invoice.number} · {formatMoney(
                      invoice.amount, invoice.currency,
                    )}
                  </option>
                ))}
              </select></label>
            )}
            <div className="privacy-actions">
              <button type="button" onClick={() => setReview(undefined)}>
                Cancelar
              </button>
              <button className="primary-button">Confirmar decisión</button>
            </div>
          </form>
        )}
      </section>

      <section className="panel">
        <div className="advanced-heading">
          <div><span className="eyebrow">ASIGNACIÓN</span>
            <h2>Responsable por cliente</h2></div>
          <UserRoundCheck aria-hidden="true" />
        </div>
        <form className="commercial-form" onSubmit={(event) => {
          event.preventDefault();
          void run("assignment", () => store.assignClientSalesperson(
            selectedAssignmentClientId, salespersonId || undefined,
          ));
        }}>
          <label>Cliente<select value={selectedAssignmentClientId}
            onChange={(event) => setAssignmentClientId(event.target.value)}>
            {store.clients.map((client) => (
              <option key={client.id} value={client.id}>{client.name}</option>
            ))}
          </select></label>
          <label>Responsable<select value={salespersonId}
            onChange={(event) => setSalespersonId(event.target.value)}>
            <option value="">Sin asignar</option>
            {store.teamMembers.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name} · {member.role}
              </option>
            ))}
          </select></label>
          <button disabled={store.runtime !== "supabase" || Boolean(busy)}>
            Guardar asignación
          </button>
        </form>
      </section>

      <CommercialOperationsPanels store={store} busy={busy} run={run} />
      {message && <p className="form-status panel" role="status">{message}</p>}
    </div>
  );
}
