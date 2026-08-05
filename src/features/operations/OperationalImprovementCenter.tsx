import { useCallback, useEffect, useMemo, useState } from "react";
import { Beaker, CalendarClock, Check, KeyRound, Link2, ListChecks,
  RefreshCw, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { useCobraClaroOperations, useCobraClaroSession } from
  "../../application/providers/CobraClaroSlices";
import type { OperationalImprovementConsole } from
  "../../domain/contracts/OperationalPlatform";
import { formatMoney } from "../../shared/lib/formatters";

function dateOffset(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

export function OperationalImprovementCenter() {
  const { runtime } = useCobraClaroSession();
  const actions = useCobraClaroOperations();
  const { loadOperationalImprovementConsole, renewPresenceLease } = actions;
  const [data, setData] = useState<OperationalImprovementConsole>();
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [backtestName, setBacktestName] = useState("Mora temprana multicanal");
  const [integrationName, setIntegrationName] = useState("Integración contable");
  const [providerKey, setProviderKey] = useState("erp");
  const [accessReason, setAccessReason] = useState("Atender una incidencia operativa prioritaria");
  const [reportName, setReportName] = useState("Resumen semanal de cobranza");
  const [deliveryReference, setDeliveryReference] = useState("download");
  const [flagKey, setFlagKey] = useState("collection_experiment_candidate");

  const load = useCallback(async () => {
    if (!loadOperationalImprovementConsole) return;
    setBusy("load");
    try {
      setData(await loadOperationalImprovementConsole());
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo cargar el centro operativo.");
    } finally { setBusy(""); }
  }, [loadOperationalImprovementConsole]);

  useEffect(() => {
    if (runtime !== "supabase") return undefined;
    const timer = window.setTimeout(() => void load(), 0);
    if (renewPresenceLease) {
      void renewPresenceLease("operations").catch(() => undefined);
    }
    return () => window.clearTimeout(timer);
  }, [load, renewPresenceLease, runtime]);

  async function run(id: string, action: () => Promise<unknown>, success: string) {
    setBusy(id); setMessage("");
    try { await action(); setMessage(success); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "La operación no se completó."); }
    finally { setBusy(""); }
  }

  const overdueItems = useMemo(() => data?.workItems.filter((item) =>
    item.slaDueAt && new Date(item.slaDueAt).getTime() < new Date(data.computedAt).getTime()).length ?? 0,
  [data]);
  if (runtime !== "supabase" || !loadOperationalImprovementConsole) return null;

  return <section className="advanced-suite operational-improvement-center">
    <header className="suite-heading"><div><span className="eyebrow">CENTRO OPERATIVO AUTORITATIVO</span>
      <h2>Trabajo, experimentos y gobierno en una sola bandeja</h2>
      <p>Los cambios se guardan en el servidor, aplican separación de funciones y conservan evidencia.</p></div>
      <button className="secondary-button" disabled={busy === "load"} onClick={() => void load()}>
        <RefreshCw size={17} /> Actualizar</button></header>
    {message && <div className="import-result" role="status">{message}</div>}
    {!data && busy === "load" && <div className="advanced-empty">Cargando operación autoritativa…</div>}
    {data && <>
      <div className="operational-hub-metrics">
        <article><strong>{data.workItems.length}</strong><span>trabajos abiertos</span></article>
        <article><strong>{overdueItems}</strong><span>SLA vencidos</span></article>
        <article><strong>{data.experiments.filter((item) => item.status === "running").length}</strong><span>experimentos activos</span></article>
        <article><strong>{data.integrations.filter((item) => item.status !== "approved").length}</strong><span>integraciones en revisión</span></article>
      </div>
      <div className="advanced-grid operations-grid">
        <article className="panel advanced-panel operational-inbox"><h3><ListChecks /> Bandeja unificada</h3>
          <div className="task-list">{data.workItems.map((item) => <div className="task-item" key={item.id}>
            <span className={`status-badge ${item.priority}`}>{item.priority}</span><div><strong>{item.title}</strong>
              <span>{item.sourceType} · {item.detail || "Sin detalle"}{item.slaDueAt ? ` · SLA ${new Date(item.slaDueAt).toLocaleString("es-PE")}` : ""}</span></div>
            {actions.completeOperationalWorkItem && <button disabled={busy === item.id}
              onClick={() => void run(item.id, () => actions.completeOperationalWorkItem!(item.id,
                "Gestión completada desde la bandeja autoritativa", item.version), "Trabajo completado.")}>
              <Check size={16} /> Completar</button>}</div>)}
            {!data.workItems.length && <div className="advanced-empty">No hay trabajos abiertos.</div>}</div>
          {actions.saveWorkspaceView && <button className="secondary-button" disabled={busy === "view"}
            onClick={() => void run("view", () => actions.saveWorkspaceView!("Prioridades operativas",
              "operations", { priority: ["critical","high"], status: ["open","in_progress"] }, true),
            "Vista compartida guardada.")}><SlidersHorizontal size={16} /> Guardar vista prioritaria</button>}
        </article>

        <article className="panel advanced-panel strategy-lab"><h3><Beaker /> Laboratorio de estrategia</h3>
          <label>Nombre del backtest<input value={backtestName}
            onChange={(event) => setBacktestName(event.target.value)} /></label>
          {actions.requestCollectionStrategyBacktest && <button disabled={busy === "backtest" || backtestName.trim().length < 3}
            onClick={() => void run("backtest", () => actions.requestCollectionStrategyBacktest!(backtestName,
              { segment: "overdue", daysOverdue: 15, channels: ["whatsapp","task"], humanApproval: true },
              dateOffset(-180), dateOffset(0)), "Backtest encolado; el resultado no se presentará como causal.")}>Solicitar backtest</button>}
          {actions.createCollectionStrategyExperiment && <button className="secondary-button" disabled={busy === "experiment"}
            onClick={() => void run("experiment", () => actions.createCollectionStrategyExperiment!({
              name: `${backtestName} ${dateOffset(0)}`, hypothesis: "El contacto temprano con aprobación humana aumenta la recuperación sin elevar reclamos.",
              variants: [{ key: "control", label: "Control", treatment: "Flujo vigente" },
                { key: "early", label: "Contacto temprano", treatment: "Recordatorio 15 días antes" }],
              metric: "recovered_amount", allocationPercent: 10,
              startsAt: new Date().toISOString(), endsAt: new Date(Date.now()+30*86_400_000).toISOString(),
            }), "Experimento controlado iniciado con 10% de asignación.")}>Iniciar experimento A/B</button>}
          <div className="task-list">{data.backtests.slice(0, 5).map((item) => <div className="task-item" key={item.id}>
            <span className={`status-badge ${item.status}`}>{item.status}</span><div><strong>{item.name}</strong>
              <span>{item.metrics ? `${String(item.metrics.eligibleInvoices ?? 0)} facturas · recuperado histórico ${String(item.metrics.historicalRecovered ?? 0)}` : item.lastError ?? "Esperando worker"}</span></div></div>)}
            {data.experiments.slice(0, 5).map((item) => <div className="task-item" key={item.id}>
              <span className={`status-badge ${item.status}`}>{item.status}</span><div><strong>{item.name}</strong>
                <span>{item.metric} · {item.allocationPercent}% · {item.hypothesis}</span></div></div>)}</div>
        </article>

        <article className="panel advanced-panel access-integration-center"><h3><ShieldCheck /> Acceso e integraciones</h3>
          <label>Motivo del acceso temporal<textarea value={accessReason}
            onChange={(event) => setAccessReason(event.target.value)} /></label>
          {actions.requestJustInTimeAccess && <button disabled={busy === "jit" || accessReason.trim().length < 10}
            onClick={() => void run("jit", () => actions.requestJustInTimeAccess!("incidents.manage",
              accessReason, 30), "Acceso temporal enviado a aprobación separada.")}><KeyRound size={16} /> Solicitar 30 minutos</button>}
          <hr /><label>Integración<input value={integrationName}
            onChange={(event) => setIntegrationName(event.target.value)} /></label>
          <label>Proveedor<input value={providerKey}
            onChange={(event) => setProviderKey(event.target.value)} /></label>
          {actions.submitIntegrationApproval && <button className="secondary-button"
            disabled={busy === "integration" || integrationName.trim().length < 3 || providerKey.trim().length < 2}
            onClick={() => void run("integration", () => actions.submitIntegrationApproval!(integrationName,
              providerKey, "sandbox", ["reports:receive","financial:export"]),
            "Integración sandbox enviada a revisión de seguridad y contrato.")}><Link2 size={16} /> Solicitar integración</button>}
          <div className="task-list">{data.accessRequests.slice(0, 4).map((item) => <div className="task-item" key={item.id}>
            <span className={`status-badge ${item.status}`}>{item.status}</span><div><strong>{item.permission}</strong>
              <span>{item.durationMinutes} min · {item.reason}</span></div></div>)}
            {data.integrations.slice(0, 4).map((item) => <div className="task-item" key={item.id}>
              <span className={`status-badge ${item.status}`}>{item.status}</span><div><strong>{item.name}</strong>
                <span>{item.providerKey} · {item.environment} · {item.capabilities.join(", ")}</span></div></div>)}</div>
        </article>

        <article className="panel advanced-panel lifecycle-center"><h3><CalendarClock /> Gobierno y continuidad</h3>
          <label>Reporte<input value={reportName} onChange={(event) => setReportName(event.target.value)} /></label>
          <label>Referencia de entrega<input value={deliveryReference}
            onChange={(event) => setDeliveryReference(event.target.value)} /></label>
          {actions.scheduleOperationalReport && <button disabled={busy === "report"}
            onClick={() => void run("report", () => actions.scheduleOperationalReport!(reportName,
              "collections", "weekly", deliveryReference), "Reporte semanal programado.")}>Programar reporte</button>}
          {actions.configureRetentionPolicy && <button className="secondary-button" disabled={busy === "retention"}
            onClick={() => void run("retention", () => actions.configureRetentionPolicy!({
              clients: 2555, messages: 730, audit: 2555, financial: 3650,
            }, "Obligaciones contractuales, tributarias y atención de derechos del titular."),
            "Política de retención enviada a revisión.")}>Versionar retención</button>}
          {actions.configureFiscalCalendar && <button className="secondary-button" disabled={busy === "fiscal"}
            onClick={() => void run("fiscal", () => actions.configureFiscalCalendar!(
              "Calendario fiscal principal", 1, 10), "Calendario fiscal configurado.")}>Configurar cierre fiscal</button>}
          <label>Feature flag<input value={flagKey} onChange={(event) => setFlagKey(event.target.value)} /></label>
          {actions.configureFeatureFlagLifecycle && <button className="secondary-button" disabled={busy === "flag"}
            onClick={() => void run("flag", () => actions.configureFeatureFlagLifecycle!(flagKey,
              "Recuperación incremental sin aumento de reclamos", new Date(Date.now()+30*86_400_000).toISOString()),
            "Flag creado apagado, con propietario y revisión en 30 días.")}>Crear flag gobernado</button>}
          <div className="task-list">{data.reports.slice(0, 3).map((item) => <div className="task-item" key={item.id}>
            <CalendarClock size={17} /><div><strong>{item.name}</strong><span>{item.recurrence} · {item.status} · próxima {new Date(item.nextRunAt).toLocaleString("es-PE")}</span></div></div>)}
            {data.portalPlans.slice(0, 3).map((item) => <div className="task-item" key={item.id}>
              <span className={`status-badge ${item.status}`}>{item.status}</span><div><strong>Plan de {item.installmentCount} cuotas</strong>
                <span>{formatMoney(item.totalAmount, item.currency)} · portal del cliente</span></div></div>)}
            {data.validations.slice(0, 3).map((item) => <div className="task-item" key={item.id}>
              <span className={`status-badge ${item.status}`}>{item.status}</span><div><strong>{item.type}</strong>
                <span>{item.environment} · release {item.releaseId}</span></div></div>)}</div>
        </article>
      </div>
      <small>Calculado {new Date(data.computedAt).toLocaleString("es-PE")} · {data.presence.length} presencias activas · {data.savedViews.length} vistas autoritativas.</small>
    </>}
  </section>;
}
