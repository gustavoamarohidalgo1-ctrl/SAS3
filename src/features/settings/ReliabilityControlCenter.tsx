import { useEffect, useState } from "react";
import { Activity, BellRing, Building2, CalendarClock, CloudCog, RefreshCcw, ServerCog, WifiOff } from "lucide-react";
import { useCobraClaroOperations, useCobraClaroPortfolio, useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { usePersistentObject } from "../../shared/hooks/usePersistentObject";
import { LocalDraftNotice } from "../../shared/components/LocalDraftNotice";
import type { OperationalHealth } from "../../domain/contracts/OperationalHealth";
import { ConnectedFinancialControls } from "./ConnectedFinancialControls";
import { webVitalEvent, webVitalsStorageKey, type WorkspaceWebVital } from "../../app/telemetry/installWebVitalsTelemetry";

interface FailedEvent { id: string; name: string; attempts: number; status: "failed" | "queued" | "replayed"; }
interface Conflict { id: string; entity: string; local: string; remote: string; resolution?: "local" | "remote" | "merge"; }
interface ScheduledReport { id: string; name: string; frequency: string; recipients: string; active: boolean; }
type ServiceHealth = [name: string, state: string, tone: string];

function connectedServices(health: OperationalHealth): ServiceHealth[] {
  const status = (count: number, issue: string, healthy: string,
    issueTone: string = "pending"): ServiceHealth =>
    ["", count ? `${count} ${issue}` : healthy, count ? issueTone : "healthy"];
  const outbox = status(health.outboxPending, "pendientes", "al día");
  const messages = status(health.messagesQueued, "en cola", "al día");
  const payments = status(health.recentProviderFailures, "fallos recientes", "sin fallos recientes", "failed");
  const reconciliation = status(health.openReconciliationExceptions, "excepciones abiertas", "al día");
  const recovery = status(health.deadLetters, "eventos por resolver", "sin eventos fallidos", "failed");
  const documents: ServiceHealth = health.recentDocumentFailures
    ? ["Documentos", `${health.recentDocumentFailures} fallos recientes`, "failed"]
    : ["Documentos", health.documentsPending ? `${health.documentsPending} pendientes` : "al día",
      health.documentsPending ? "pending" : "healthy"];
  return [["Base de datos", "conectada", "healthy"], ["Cola de comandos", outbox[1], outbox[2]],
    ["Mensajería", messages[1], messages[2]], ["Pagos", payments[1], payments[2]],
    ["Conciliación", reconciliation[1], reconciliation[2]], ["Recuperación", recovery[1], recovery[2]],
    documents];
}

function serviceHealth(runtime: string, health: OperationalHealth | null, outboxLength: number) {
  if (runtime === "supabase" && health) return connectedServices(health);
  if (runtime === "supabase") return ["Base de datos", "Cola de comandos", "Mensajería", "Pagos",
    "Conciliación", "Recuperación", "Documentos"].map<ServiceHealth>((name) => [name, "sin verificar", "unknown"]);
  return [["Base de datos", "demo", "demo"],
    ["Cola de comandos", outboxLength ? "pendiente" : "demo", "demo"],
    ["Mensajería", "sandbox", "demo"], ["Pagos", "sandbox", "demo"],
    ["Conciliación", "demo", "demo"], ["Recuperación", "demo", "demo"],
    ["Documentos", "demo", "demo"]] satisfies ServiceHealth[];
}

export function ReliabilityControlCenter() {
  const { runtime, user } = useCobraClaroSession();
  const { outbox } = useCobraClaroPortfolio();
  const { operationalHealth } = useCobraClaroOperations();
  const [events, setEvents] = usePersistentList<FailedEvent>("cobraclaro:failed-events", [
    { id: "event-demo", name: "payment.webhook", attempts: 2, status: "failed" },
  ]);
  const [conflicts, setConflicts] = usePersistentList<Conflict>("cobraclaro:offline-conflicts", []);
  const [reports, setReports] = usePersistentList<ScheduledReport>("cobraclaro:scheduled-reports", []);
  const [workspaces, setWorkspaces] = usePersistentList("cobraclaro:workspace-templates", [
    { id: "workspace-main", name: "Operación principal", role: "owner", active: true },
  ]);
  const [subscriptions, setSubscriptions] = usePersistentObject("cobraclaro:entity-subscriptions", {
    criticalClients: true, brokenPromises: true, providerFailures: true,
  });
  const [vitals, setVitals] = useState<Record<string, WorkspaceWebVital>>(() => {
    try { return JSON.parse(sessionStorage.getItem(webVitalsStorageKey) ?? "{}"); }
    catch { return {}; }
  });
  useEffect(() => {
    const update = (event: Event) => {
      const metric = (event as CustomEvent<WorkspaceWebVital>).detail;
      setVitals((current) => ({ ...current, [metric.name]: metric }));
    };
    window.addEventListener(webVitalEvent, update);
    return () => window.removeEventListener(webVitalEvent, update);
  }, []);
  const [reportName, setReportName] = useState("Resumen semanal de cartera");
  const [recipients, setRecipients] = useState(user?.email ?? "finanzas@empresa.com");
  const services = serviceHealth(runtime, operationalHealth, outbox?.length ?? 0);
  return <section className="advanced-suite reliability-control-center">
    <header className="suite-heading"><div><span className="eyebrow">CONFIABILIDAD OPERATIVA</span>
      <h2>Salud, recuperación y seguimiento</h2><p>Visibilidad de proveedores, conflictos, eventos y reportes sin ocultar estados degradados.</p></div><ServerCog /></header>
    {runtime === "supabase" && !operationalHealth && <LocalDraftNotice>
      Esta maqueta no consulta monitores, colas ni proveedores reales. No debe
      utilizarse como evidencia de salud operativa.
    </LocalDraftNotice>}
    {runtime === "supabase" && operationalHealth && <small>
      Señal autoritativa calculada {new Date(operationalHealth.computedAt).toLocaleString("es-PE")} · {operationalHealth.pendingApprovals} aprobaciones pendientes
    </small>}
    <div className="reliability-health-grid">{services.map(([name, state, tone]) => <article className="panel" key={name}>
      <span className={`health-dot ${tone}`} /><strong>{name}</strong><small>{state}</small></article>)}</div>
    <ConnectedFinancialControls view="reliability" />
    <div className="suite-grid">
      {runtime === "local" && <article className="panel suite-card event-replay-card"><h3><RefreshCcw /> Eventos fallidos</h3>
        {events.map((event) => <div key={event.id}><span><b>{event.name}</b><small>{event.attempts} intentos · {event.status}</small></span>
          <button onClick={() => setEvents(events.map((item) => item.id === event.id ? { ...item, status: "replayed", attempts: item.attempts + 1 } : item))}>Reproducir idempotente</button></div>)}</article>}
      {runtime === "local" && <article className="panel suite-card conflict-center"><h3><WifiOff /> Conflictos offline</h3>
        <button onClick={() => setConflicts([...conflicts, { id: crypto.randomUUID(), entity: "Cliente de demostración",
          local: "Teléfono actualizado localmente", remote: "Responsable actualizado remotamente" }])}>Simular conflicto</button>
        {conflicts.map((conflict) => <details key={conflict.id}><summary>{conflict.entity}</summary><del>{conflict.local}</del><ins>{conflict.remote}</ins>
          <div>{(["local", "remote", "merge"] as const).map((resolution) => <button key={resolution}
            onClick={() => setConflicts(conflicts.map((item) => item.id === conflict.id ? { ...item, resolution } : item))}>{resolution}</button>)}</div>
          {conflict.resolution && <small>Resolución: {conflict.resolution}</small>}</details>)}</article>}
      <article className="panel suite-card scheduled-report-card"><h3><CalendarClock /> Reportes programados</h3>
        <input aria-label="Nombre del reporte" value={reportName} onChange={(event) => setReportName(event.target.value)} />
        <input aria-label="Destinatarios" value={recipients} onChange={(event) => setRecipients(event.target.value)} />
        <button onClick={() => setReports([...reports, { id: crypto.randomUUID(), name: reportName,
          frequency: "weekly", recipients, active: true }])}>Programar cada lunes</button>
        {reports.map((report) => <span key={report.id}><b>{report.name}</b><small>{report.frequency} · {report.recipients}</small></span>)}</article>
      <article className="panel suite-card workspace-template-card"><h3><Building2 /> Espacios y plantillas</h3>
        {workspaces.map((workspace: { id: string; name: string; role: string; active: boolean }) => <span key={workspace.id}><b>{workspace.name}</b><small>Inicio para {workspace.role}</small></span>)}
        <button onClick={() => setWorkspaces([...workspaces, { id: crypto.randomUUID(), name: `Espacio ${workspaces.length + 1}`,
          role: "collector", active: false }])}>Crear desde plantilla de cobranza</button></article>
      <article className="panel suite-card subscription-card"><h3><BellRing /> Suscripciones</h3>
        {Object.entries(subscriptions).map(([key, value]) => <label key={key}><span>{key}</span><input type="checkbox" checked={value}
          onChange={(event) => setSubscriptions({ ...subscriptions, [key]: event.target.checked })} /></label>)}</article>
      <article className="panel suite-card performance-readiness-card"><h3><Activity /> Escala y rendimiento</h3>
        {Object.values(vitals).map((metric) => <span key={metric.name}><b>{metric.name}</b>
          <small>{metric.value.toFixed(metric.name === "CLS" ? 3 : 0)} · {metric.rating} · {metric.capability}</small></span>)}
        {!Object.keys(vitals).length && <><strong>100 000+</strong><span>registros objetivo</span>
          <small>Las métricas LCP, INP y CLS aparecerán al completar una navegación medible.</small></>}
        <progress max="3" value={Object.values(vitals).filter((metric) => metric.rating === "good").length} />
        <em>{Object.keys(vitals).length ? "Web Vitals observados en esta sesión" : "Esperando evidencia del navegador"}</em></article>
      <article className="panel suite-card adaptive-security-card"><h3><CloudCog /> Seguridad adaptativa</h3>
        <span>Operaciones de bajo riesgo: sesión vigente</span><span>Exportación masiva: solicitar MFA</span>
        <span>Cambio de crédito: aprobación reforzada</span><span>Nuevo dispositivo: desafío adicional</span></article>
    </div>
  </section>;
}
