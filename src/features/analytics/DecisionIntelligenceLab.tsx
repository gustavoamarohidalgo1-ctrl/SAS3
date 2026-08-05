import { useState } from "react";
import { BrainCircuit, CalendarRange, MessageCircleQuestion, ShieldQuestion, TrendingUp } from "lucide-react";
import { useAnalyticsCapability } from "../../application/providers/CobraClaroCapabilities";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { formatMoney } from "../../shared/lib/formatters";
import {
  clientRiskProbability, forecastCash, recommendContact, simulateRecovery,
} from "../../domain/advanced-operations";

interface InsightFeedback { id: string; insight: string; useful: boolean; createdAt: string; }

export function DecisionIntelligenceLab() {
  const { clients = [], invoices = [], payments = [],
    today = new Date().toISOString().slice(0, 10), currency = "PEN" } = useAnalyticsCapability();
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = usePersistentList<InsightFeedback>("cobraclaro:insight-feedback", []);
  const client = clients.find((item) => item.id === clientId);
  const forecast = forecastCash(invoices, payments, today);
  const risk = client ? clientRiskProbability(client, invoices, today) : { score: 0, factors: [] };
  const contact = client ? recommendContact(client) : undefined;
  const scenario = simulateRecovery(invoices, selectedIds);
  const clientInvoices = invoices.filter((invoice) => invoice.clientId === clientId &&
    !["paid", "cancelled"].includes(invoice.status));
  const clientBalance = clientInvoices.reduce((sum, invoice) => sum + (invoice.outstandingAmount ?? invoice.amount), 0);
  const copilotDraft = client
    ? `Hola ${client.contact}, registramos ${clientInvoices.length} documento(s) pendiente(s) por ${formatMoney(clientBalance, currency)}. ` +
      "¿Podemos confirmar una fecha de pago o revisar alguna observación?"
    : "Selecciona un cliente para preparar un borrador.";
  const churnSignals = clients.map((item) => {
    const related = invoices.filter((invoice) => invoice.clientId === item.id);
    const lastIssue = [...related].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))[0]?.issuedAt;
    const stale = lastIssue ? Math.floor((new Date(today).valueOf() - new Date(lastIssue).valueOf()) / 86_400_000) : 999;
    return { client: item, score: Math.min(95, Math.round(stale * .45 + (item.risk === "critical" ? 30 : 0))), stale };
  }).sort((a, b) => b.score - a.score).slice(0, 5);
  const useful = feedback.filter((item) => item.useful).length;
  const precision = feedback.length ? Math.round(useful / feedback.length * 100) : 0;
  const recordFeedback = (insight: string, isUseful: boolean) => setFeedback([...feedback, {
    id: crypto.randomUUID(), insight, useful: isUseful, createdAt: new Date().toISOString(),
  }]);

  return <section className="advanced-suite intelligence-lab">
    <header className="suite-heading"><div><span className="eyebrow">LABORATORIO DE DECISIONES</span>
      <h2>Predicciones verificables y control humano</h2><p>Cada recomendación muestra factores, confianza y espacio para corregirla.</p></div><BrainCircuit /></header>
    <div className="forecast-scenarios">{(["conservative", "base", "optimistic"] as const).map((key) => <article key={key}>
      <span>{key === "conservative" ? "Conservador" : key === "base" ? "Base" : "Optimista"}</span>
      <strong>{formatMoney(forecast[key], currency)}</strong><i style={{ width: `${Math.max(8, forecast.optimistic ? forecast[key] / forecast.optimistic * 100 : 0)}%` }} /></article>)}</div>
    <div className="suite-grid">
      <article className="panel suite-card copilot-card"><h3><MessageCircleQuestion /> Copiloto con aprobación</h3>
        <select value={clientId} onChange={(event) => setClientId(event.target.value)}>{clients.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select>
        <textarea aria-label="Borrador sugerido" readOnly value={copilotDraft} />
        <footer><button onClick={() => void navigator.clipboard?.writeText(copilotDraft)}>Copiar borrador</button>
          <small>Nunca se envía automáticamente.</small></footer>
      </article>
      <article className="panel suite-card"><h3><ShieldQuestion /> Riesgo de incumplimiento</h3>
        <strong className="probability-score">{risk.score}%</strong>{risk.factors.map((factor) => <span key={factor}>• {factor}</span>)}
        <div className="feedback-row"><span>¿Fue útil?</span><button onClick={() => recordFeedback("risk", true)}>Sí</button>
          <button onClick={() => recordFeedback("risk", false)}>Corregir</button></div>
      </article>
      <article className="panel suite-card"><h3><CalendarRange /> Canal y horario sugerido</h3>
        {contact && <><strong>{contact.channel}</strong><span>{contact.window}</span><small>{contact.reason}</small></>}
        <div className="feedback-row"><span>¿Funcionó?</span><button onClick={() => recordFeedback("channel", true)}>Sí</button>
          <button onClick={() => recordFeedback("channel", false)}>No</button></div>
      </article>
      <article className="panel suite-card"><h3><TrendingUp /> Señales de abandono</h3>
        {churnSignals.map((item) => <span className="risk-list-row" key={item.client.id}><b>{item.client.name}</b>
          <small>{item.stale} días sin nueva factura</small><em>{item.score}%</em></span>)}
      </article>
      <article className="panel suite-card scenario-builder"><h3><TrendingUp /> Simulador de cuentas</h3>
        {invoices.filter((invoice) => !["paid", "cancelled"].includes(invoice.status)).slice(0, 8).map((invoice) => <label key={invoice.id}>
          <input type="checkbox" checked={selectedIds.includes(invoice.id)} onChange={(event) => setSelectedIds(event.target.checked
            ? [...selectedIds, invoice.id] : selectedIds.filter((id) => id !== invoice.id))} />{invoice.number}</label>)}
        <strong>{scenario.accounts} cuentas · {formatMoney(scenario.expected, currency)} recuperación esperada</strong>
      </article>
      <article className="panel suite-card"><h3><BrainCircuit /> Calidad del modelo</h3>
        <strong className="probability-score">{precision}%</strong><span>aceptación observada</span>
        <small>{feedback.length} evaluaciones humanas · modelo heurístico v1</small>
        <progress max="100" value={precision} />
      </article>
    </div>
  </section>;
}
