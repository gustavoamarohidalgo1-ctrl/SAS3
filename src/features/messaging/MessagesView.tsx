import { useEffect, useMemo, useState } from "react";
import { Clock3, Send } from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroPortfolio,
} from "../../application/providers/CobraClaroSlices";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";

export function MessagesView() {
  const draftKey = scopedStorageKey(
    "cobraclaro:message-template-draft",
    usePersistenceScope(),
  );
  const { clients, invoices } = useCobraClaroPortfolio();
  const { messageEvents, messageTemplates, whatsappConnected,
    sendWhatsappMessage } = useCobraClaroOperations();
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [template, setTemplate] = useState(() =>
    window.localStorage?.getItem(draftKey) ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => {
    try { if (template) window.localStorage?.setItem(draftKey, template); }
    catch { /* El borrador local es opcional. */ }
  }, [draftKey, template]);
  const conversations = useMemo(
    () =>
      clients
        .map((client) => ({
          client,
          events: messageEvents.filter((event) => event.clientId === client.id),
        }))
        .filter(({ client, events }) =>
          events.length > 0 || client.id === clientId,
        ),
    [clientId, clients, messageEvents],
  );
  const selected = clients.find((client) => client.id === clientId);
  const events = messageEvents
    .filter((event) => event.clientId === clientId)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  const invoice = invoices.find(
    (candidate) =>
      candidate.clientId === clientId &&
      candidate.status !== "paid" &&
      candidate.status !== "cancelled",
  );
  return (
    <section className="messages-layout panel">
      <div className="conversation-list">
        <div className="conversation-heading">
          <div>
            <span className="eyebrow">BANDEJA AUTORITATIVA</span>
            <h2>Conversaciones</h2>
          </div>
        </div>
        <div className="conversation-items">
          {conversations.map(({ client, events: clientEvents }) => (
            <button
              className={`conversation ${client.id === clientId ? "selected" : ""}`}
              key={client.id}
              onClick={() => setClientId(client.id)}
            >
              <span className="conversation-avatar">{client.name.slice(0, 2)}</span>
              <span>
                <strong>{client.name}</strong>
                <small>
                  {clientEvents[0]?.body ??
                    clientEvents[0]?.templateName ??
                    "Sin mensajes"}
                </small>
              </span>
              <time>{clientEvents[0]?.status ?? ""}</time>
            </button>
          ))}
          {!conversations.length && (
            <p className="advanced-empty">Aún no existen conversaciones reales.</p>
          )}
        </div>
      </div>
      <div className="chat-window">
        <div className="chat-header">
          <div className="conversation-avatar">
            {selected?.name.slice(0, 2) ?? "CC"}
          </div>
          <div>
            <strong>{selected?.name ?? "Selecciona un cliente"}</strong>
            <span>{selected?.contact} · {selected?.phone}</span>
          </div>
          <span className={whatsappConnected ? "whatsapp-connected" : "live-pill"}>
            <span />
            {whatsappConnected ? "WhatsApp conectado" : "Sin proveedor activo"}
          </span>
        </div>
        <div className="chat-body" aria-live="polite">
          {events.map((event) => (
            <div
              key={event.id}
              className={`message-bubble ${
                event.direction === "outbound" ? "outgoing" : "incoming"
              }`}
            >
              {event.body ??
                `Plantilla: ${event.templateName ?? "mensaje recibido"}`}
              <time>
                {new Date(event.sentAt ?? event.createdAt).toLocaleString()}
                {" · "}{event.status}
              </time>
              {event.lastError && <small>{event.lastError}</small>}
            </div>
          ))}
          {!events.length && (
            <div className="promise-card">
              <Clock3 size={18} />
              <span>La conversación comenzará con una plantilla aprobada.</span>
            </div>
          )}
        </div>
        <form
          className="chat-composer"
          onSubmit={(event) => {
            event.preventDefault();
            if (!selected) return;
            setBusy(true);
            setStatus("");
            void sendWhatsappMessage(selected.id, invoice?.id, template)
              .then(() => {
                setStatus("Mensaje encolado correctamente.");
                window.localStorage?.removeItem(draftKey);
                setTemplate("");
              })
              .catch((cause) =>
                setStatus(
                  cause instanceof Error
                    ? cause.message
                    : "No se pudo encolar el mensaje.",
                ),
              )
              .finally(() => setBusy(false));
          }}
        >
          <select
            aria-label="Plantilla de WhatsApp"
            value={template}
            onChange={(event) => setTemplate(event.target.value)}
            disabled={!whatsappConnected}
          >
            <option value="">Plantilla aprobada</option>
            {messageTemplates.map((item) => (
              <option key={item.id} value={item.name}>
                {item.name} · {item.language}
              </option>
            ))}
          </select>
          <button
            className="send-button"
            aria-label="Enviar plantilla"
            disabled={!whatsappConnected || !selected || !template || busy}
          >
            <Send size={18} />
          </button>
        </form>
        {status && <p className="form-status" role="status">{status}</p>}
      </div>
    </section>
  );
}
