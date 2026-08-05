import { useState } from "react";
import { Clock3, Link2, MailCheck, MessageCircleMore, Send, Star } from "lucide-react";
import {
  useCobraClaroOperations, useCobraClaroPortfolio, useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";

type Channel = "whatsapp" | "email" | "call";
interface ConversationItem {
  id: string; clientId: string; channel: Channel; direction: "in" | "out";
  text: string; status: "draft" | "queued" | "sent" | "delivered" | "read" | "failed"; createdAt: string;
}
interface ContactPolicy { id: string; clientId: string; quietFrom: string; quietTo: string; maxWeekly: number; }

export function CustomerEngagementHub() {
  const ratingKey = scopedStorageKey("cobraclaro:last-service-rating", usePersistenceScope());
  const { clients, createPortalLink } = useCobraClaroPortfolio();
  const { messageEvents } = useCobraClaroOperations();
  const { runtime } = useCobraClaroSession();
  const [conversations, setConversations] = usePersistentList<ConversationItem>("cobraclaro:omnichannel", []);
  const [policies, setPolicies] = usePersistentList<ContactPolicy>("cobraclaro:contact-policies", []);
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [draft, setDraft] = useState("");
  const [linkStatus, setLinkStatus] = useState("");
  const policy = policies.find((item) => item.clientId === clientId) ?? {
    id: `policy:${clientId}`, clientId, quietFrom: "20:00", quietTo: "08:00", maxWeekly: 3,
  };
  const savePolicy = (next: ContactPolicy) => setPolicies([
    ...policies.filter((item) => item.clientId !== clientId), next,
  ]);
  const queueMessage = () => {
    setConversations([...conversations, { id: crypto.randomUUID(), clientId, channel,
      direction: "out", text: draft, status: "queued", createdAt: new Date().toISOString() }]);
    setDraft("");
  };

  return <section className="advanced-suite engagement-hub">
    <header className="suite-heading"><div><span className="eyebrow">RELACIÓN CON CLIENTES</span>
      <h2>Bandeja omnicanal y autoservicio</h2><p>Consentimiento, frecuencia y entrega visibles antes de cada contacto.</p></div><MessageCircleMore /></header>
    <div className="suite-grid">
      <article className="panel suite-card inbox-composer"><h3><Send /> Nueva conversación</h3>
        <label>Cliente<select value={clientId} onChange={(event) => setClientId(event.target.value)}>
          {clients.map((client) => <option value={client.id} key={client.id}>{client.name}</option>)}</select></label>
        <label>Canal<select value={channel} onChange={(event) => setChannel(event.target.value as Channel)}>
          <option value="whatsapp">WhatsApp</option><option value="email">Correo</option><option value="call">Nota de llamada</option></select></label>
        <textarea value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Escribe un mensaje sujeto a aprobación…" />
        <button disabled={!draft.trim()} onClick={queueMessage}>Guardar en cola</button>
        <small>{runtime === "supabase" ? "El proveedor autoritativo procesa la cola aprobada." : "Demo: no se envían mensajes externos."}</small>
      </article>
      <article className="panel suite-card contact-policy"><h3><Clock3 /> Contacto responsable</h3>
        <label>Silencio desde<input type="time" value={policy.quietFrom} onChange={(event) => savePolicy({ ...policy, quietFrom: event.target.value })} /></label>
        <label>Hasta<input type="time" value={policy.quietTo} onChange={(event) => savePolicy({ ...policy, quietTo: event.target.value })} /></label>
        <label>Máximo semanal<input type="number" min="1" max="10" value={policy.maxWeekly}
          onChange={(event) => savePolicy({ ...policy, maxWeekly: Number(event.target.value) })} /></label>
        <span className="consent-state">{clients.find((client) => client.id === clientId)?.whatsappOptInAt
          ? "Consentimiento WhatsApp vigente" : "WhatsApp requiere consentimiento"}</span>
      </article>
      <article className="panel suite-card delivery-timeline"><h3><MailCheck /> Entrega y respuesta</h3>
        {[...conversations].reverse().slice(0, 8).map((item) => <span key={item.id}>
          <i className={item.status} /><b>{clients.find((client) => client.id === item.clientId)?.name}</b>
          <small>{item.channel} · {item.status}</small><em>{item.text}</em></span>)}
        {!conversations.length && <p>{messageEvents.length} eventos del proveedor disponibles; inicia una conversación.</p>}
      </article>
      <article className="panel suite-card payment-link-card"><h3><Link2 /> Enlace individual</h3>
        <p>Genera un acceso seguro con expiración; la conciliación depende de la pasarela configurada.</p>
        <button disabled={runtime !== "supabase" || !clientId} onClick={() => {
          setLinkStatus("Generando…"); void createPortalLink(clientId).then((token) => {
            const url = `${window.location.origin}/pago#token=${encodeURIComponent(token)}`;
            return navigator.clipboard?.writeText(url).then(() => setLinkStatus("Enlace copiado y listo para revisión."));
          }).catch(() => setLinkStatus("El proveedor no pudo generar el enlace."));
        }}>Crear enlace seguro</button><span role="status">{linkStatus}</span>
      </article>
      <article className="panel suite-card"><h3><Star /> Voz del cliente</h3>
        <p>Encuesta posterior: claridad del estado de cuenta y facilidad para resolver.</p>
        <div className="rating-row">{[1, 2, 3, 4, 5].map((rating) => <button key={rating}
          onClick={() => { try { window.localStorage?.setItem(ratingKey, String(rating)); } catch { /* opcional */ } }}>{rating}★</button>)}</div>
      </article>
    </div>
  </section>;
}
