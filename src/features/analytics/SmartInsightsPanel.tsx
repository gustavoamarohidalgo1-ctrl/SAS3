import { useMemo, useState } from "react";
import { AlertTriangle, BrainCircuit, CalendarClock, Sparkles, Target } from "lucide-react";
import { useAnalyticsCapability } from "../../application/providers/CobraClaroCapabilities";
import { formatDate, formatMoney } from "../../shared/lib/formatters";
import {
  buildSmartActions,
  buildTeamGoals,
  compareRecoveryPeriods,
  detectPortfolioAnomalies,
  predictPaymentDate,
} from "./smartInsights";

export function SmartInsightsPanel() {
  const { clients = [], invoices = [], payments = [], promises = [],
    collectionTasks = [], invoiceDisputes = [], teamMembers = [],
    currency = "PEN", region, today = new Date().toISOString().slice(0, 10),
  } = useAnalyticsCapability();
  const [scenario, setScenario] = useState(40);
  const [periodDays, setPeriodDays] = useState<30 | 60 | 90>(30);
  const actions = useMemo(() => buildSmartActions({ clients, invoices, promises,
    disputes: invoiceDisputes, tasks: collectionTasks, today }),
  [clients, collectionTasks, invoiceDisputes, invoices, promises, today]);
  const anomalies = useMemo(() => detectPortfolioAnomalies(clients, invoices, payments),
    [clients, invoices, payments]);
  const comparison = compareRecoveryPeriods(payments, today, periodDays);
  const overdue = invoices.filter((invoice) =>
    !["paid", "cancelled"].includes(invoice.status) && invoice.dueAt < today)
    .reduce((sum, invoice) => sum + (invoice.outstandingAmount ?? invoice.amount), 0);
  const goals = buildTeamGoals(clients, invoices, teamMembers);
  const firstInvoice = invoices.find((invoice) => !["paid", "cancelled"].includes(invoice.status));
  const prediction = firstInvoice && predictPaymentDate(firstInvoice, invoices, payments);
  return <div className="smart-insights-grid">
    <section className="panel smart-actions-panel">
      <div className="advanced-heading"><div><span className="eyebrow">PRÓXIMA MEJOR ACCIÓN</span>
        <h2>Recomendaciones explicables</h2></div><BrainCircuit /></div>
      {actions.map((action) => <article key={action.invoiceId}>
        <span>{action.confidence}%</span><div><strong>{action.title}</strong>
          <small>{action.clientName} · {action.reason}</small></div>
      </article>)}
      {!actions.length && <p>La cartera no requiere acciones extraordinarias.</p>}
    </section>
    <section className="panel recovery-simulator">
      <div className="advanced-heading"><div><span className="eyebrow">SIMULADOR</span>
        <h2>Escenario de recuperación</h2></div><Sparkles /></div>
      <div className="analytics-period-selector" role="group" aria-label="Periodo de comparación">
        {([30, 60, 90] as const).map((days) => <button key={days}
          className={periodDays === days ? "active" : ""}
          aria-pressed={periodDays === days} onClick={() => setPeriodDays(days)}>{days}d</button>)}
      </div>
      <strong>{formatMoney(overdue * scenario / 100, currency)}</strong>
      <span>si recuperas el {scenario}% de la cartera vencida</span>
      <input aria-label="Porcentaje de recuperación" type="range" min="10" max="80"
        step="5" value={scenario} onChange={(event) => setScenario(Number(event.target.value))} />
      <div><span>Últimos {periodDays} días</span><b>{formatMoney(comparison.current, currency)}</b></div>
      <div><span>{periodDays} días anteriores</span><b>{formatMoney(comparison.previous, currency)}</b></div>
      <div className="comparison-track" aria-label={`Variación ${comparison.change}%`}>
        <span style={{ width: `${Math.min(100, Math.max(4, 50 + comparison.change / 2))}%` }} />
      </div>
      <small className={comparison.change >= 0 ? "positive" : "negative"}>
        {comparison.change >= 0 ? "+" : ""}{comparison.change}% frente al periodo anterior
      </small>
    </section>
    <section className="panel anomaly-panel">
      <div className="advanced-heading"><div><span className="eyebrow">CONTROL PREVENTIVO</span>
        <h2>Anomalías detectadas</h2></div><AlertTriangle /></div>
      {anomalies.map((anomaly) => <article className={anomaly.severity} key={anomaly.id}>
        <strong>{anomaly.title}</strong><small>{anomaly.detail}</small></article>)}
      {!anomalies.length && <p>Sin pagos duplicados ni importes fuera de patrón.</p>}
      {prediction && firstInvoice && <div className="payment-prediction"><CalendarClock size={17} />
        <span><strong>{firstInvoice.number}: pago probable {formatDate(prediction.date, region.locale)}</strong>
          <small>Basado en {prediction.evidence || "la referencia inicial de"} pagos históricos; es una estimación.</small></span></div>}
    </section>
    <section className="panel team-goals-panel">
      <div className="advanced-heading"><div><span className="eyebrow">METAS SUGERIDAS</span>
        <h2>Objetivos por responsable</h2></div><Target /></div>
      {goals.map(({ member, portfolio, target }) => <article key={member.id}>
        <div><strong>{member.name}</strong><small>{formatMoney(portfolio, currency)} asignado</small></div>
        <b>{formatMoney(target, currency)}</b></article>)}
      {!goals.length && <p>Asigna clientes al equipo para calcular metas.</p>}
    </section>
  </div>;
}
