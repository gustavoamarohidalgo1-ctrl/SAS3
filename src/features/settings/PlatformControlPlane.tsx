import { useState } from "react";
import { Activity, Cloud, DatabaseBackup, Flag, Gauge, RadioTower, RefreshCw, Webhook } from "lucide-react";
import { useCobraClaroOperations, useCobraClaroPortfolio, useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { usePersistentObject } from "../../shared/hooks/usePersistentObject";
import { webhookBackoff } from "../../domain/advanced-operations";
import {
  storagePrefixForScope,
  usePersistenceScope,
} from "../../shared/hooks/PersistenceScopeContext";
import { LocalDraftNotice } from "../../shared/components/LocalDraftNotice";

interface WebhookConfig { id: string; url: string; event: string; active: boolean; attempts: number; }
interface PlatformFlags { fastTables: boolean; collaboration: boolean; advancedForecast: boolean; piiSafeTelemetry: boolean; }

function exportWorkspace(scope: string | null) {
  const values: Record<string, unknown> = {};
  const prefix = storagePrefixForScope(scope);
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    try { values[key] = JSON.parse(window.localStorage.getItem(key) ?? "null"); }
    catch { values[key] = window.localStorage.getItem(key); }
  }
  const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), values }, null, 2)], { type: "application/json" });
  const link = document.createElement("a"); link.href = URL.createObjectURL(blob);
  link.download = `cobraclaro-backup-${new Date().toISOString().slice(0, 10)}.json`; link.click(); URL.revokeObjectURL(link.href);
}

export function PlatformControlPlane() {
  const persistenceScope = usePersistenceScope();
  const { outbox } = useCobraClaroPortfolio();
  const { refreshWorkspace } = useCobraClaroOperations();
  const { runtime } = useCobraClaroSession();
  const [webhooks, setWebhooks] = usePersistentList<WebhookConfig>("cobraclaro:webhooks", []);
  const [flags, setFlags] = usePersistentObject<PlatformFlags>("cobraclaro:feature-flags", {
    fastTables: true, collaboration: true, advancedForecast: true, piiSafeTelemetry: true,
  });
  const [url, setUrl] = useState("");
  const [event, setEvent] = useState("payment.registered");
  const [status, setStatus] = useState("");
  const [restore, setRestore] = useState<Record<string, unknown>>();
  const setFlag = (key: keyof PlatformFlags, checked: boolean) => {
    const next = { ...flags, [key]: checked }; setFlags(next);
    document.documentElement.dataset.performance = next.fastTables ? "fast" : "standard";
    window.dispatchEvent(new CustomEvent("cobraclaro:feature-flags", { detail: next }));
  };
  const enablePush = async () => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setStatus("Este navegador no admite Web Push."); return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") { setStatus("Permiso de notificaciones no concedido."); return; }
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    setStatus(subscription ? "Suscripción push activa; pendiente de registrar en el endpoint del proveedor."
      : "Permiso listo; configura VAPID y el endpoint para crear la suscripción.");
  };

  return <section className="advanced-suite platform-control-plane">
    <header className="suite-heading"><div><span className="eyebrow">PLATAFORMA Y ESCALA</span>
      <h2>Control operativo del producto</h2><p>Sincronización, despliegues graduales, webhooks, rendimiento y recuperación.</p></div><Cloud /></header>
    {runtime === "supabase" && <LocalDraftNotice>
      Webhooks, flags, Push y copias de esta superficie son configuración local;
      no representan el estado del despliegue ni del proveedor.
    </LocalDraftNotice>}
    <div className="suite-grid">
      <article className="panel suite-card"><h3><RefreshCw /> Sincronización multidispositivo</h3>
        <strong>{outbox?.length ?? 0} cambios pendientes</strong><span>{runtime === "supabase" ? "Preferencias locales + workspace remoto" : "Solo este dispositivo"}</span>
        <button onClick={() => { setStatus("Sincronizando…"); void refreshWorkspace().then(() => setStatus("Sincronización completada.")); }}>Sincronizar ahora</button>
      </article>
      <article className="panel suite-card"><h3><RadioTower /> Web Push</h3>
        <p>Comprueba permiso, service worker y suscripción; la clave VAPID permanece en el proveedor.</p>
        <button onClick={() => void enablePush()}>Preparar dispositivo</button>
      </article>
      <article className="panel suite-card webhook-console"><h3><Webhook /> Consola de webhooks</h3>
        <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://erp.example/webhooks" />
        <select value={event} onChange={(e) => setEvent(e.target.value)}><option>payment.registered</option>
          <option>invoice.overdue</option><option>promise.broken</option><option>dispute.opened</option></select>
        <button disabled={!/^https:\/\//u.test(url)} onClick={() => { setWebhooks([...webhooks, { id: crypto.randomUUID(), url, event, active: true, attempts: 0 }]); setUrl(""); }}>Agregar endpoint</button>
        {webhooks.map((hook) => <span key={hook.id}><b>{hook.event}</b><small>{hook.url}</small>
          <em>{hook.attempts ? `reintento en ${webhookBackoff(hook.attempts)} s` : "listo"}</em>
          <button onClick={() => setWebhooks(webhooks.map((item) => item.id === hook.id ? { ...item, attempts: item.attempts + 1 } : item))}>Reproducir</button></span>)}
      </article>
      <article className="panel suite-card"><h3><Flag /> Feature flags</h3>
        {(Object.keys(flags) as Array<keyof PlatformFlags>).map((key) => <label className="preference-toggle" key={key}><span>{key}</span>
          <input type="checkbox" checked={flags[key]} onChange={(e) => setFlag(key, e.target.checked)} /></label>)}
      </article>
      <article className="panel suite-card"><h3><Gauge /> Escala y observabilidad</h3>
        <span><Activity /> Telemetría {flags.piiSafeTelemetry ? "sin PII habilitada" : "desactivada"}</span>
        <span>Tablas paginadas y modo rápido {flags.fastTables ? "activo" : "desactivado"}</span>
        <span>Presupuesto inicial: 280 KiB · pruebas WCAG y carga en CI</span>
        <a href="/component-catalog.html" target="_blank" rel="noreferrer">Abrir catálogo del sistema de diseño</a>
      </article>
      <article className="panel suite-card backup-card"><h3><DatabaseBackup /> Exportar y restaurar</h3>
        <button onClick={() => exportWorkspace(persistenceScope)}>Descargar copia local</button>
        <label>Seleccionar copia<input type="file" accept="application/json" onChange={(e) => {
          const file = e.target.files?.[0]; if (!file) return;
          void file.text().then((text) => {
            try {
              if (file.size > 2_000_000) throw new Error("La copia supera 2 MB.");
              const parsed = JSON.parse(text) as { version?: unknown; values?: unknown };
              if (parsed.version !== 1 || !parsed.values ||
                typeof parsed.values !== "object" || Array.isArray(parsed.values)) {
                throw new Error("La copia no tiene un formato compatible.");
              }
              setRestore(parsed.values as Record<string, unknown>);
              setStatus("Copia validada; revisa antes de restaurar.");
            } catch (cause) {
              setRestore(undefined);
              setStatus(cause instanceof Error ? cause.message : "La copia no es válida.");
            }
          });
        }} /></label>
        <button className="danger-button" disabled={!restore} onClick={() => {
          if (!restore || !window.confirm("¿Restaurar esta copia local y recargar la aplicación?")) return;
          const prefix = storagePrefixForScope(persistenceScope);
          Object.entries(restore)
            .filter(([key]) => key.startsWith(prefix))
            .forEach(([key, value]) =>
              window.localStorage.setItem(key, JSON.stringify(value)));
          window.location.reload();
        }}>Restaurar copia seleccionada</button>
      </article>
    </div>{status && <p className="form-status" role="status">{status}</p>}
  </section>;
}
