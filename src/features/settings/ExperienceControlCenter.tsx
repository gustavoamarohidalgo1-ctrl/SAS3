import { useEffect, useState } from "react";
import { BellRing, CloudCog, RefreshCw, Smartphone, Sparkles, WifiOff } from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroPortfolio,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import { usePersistentObject } from "../../shared/hooks/usePersistentObject";
import { InstallAppControl } from "./InstallAppControl";
import type { ViewName } from "../../app/view";

interface ExperiencePreferences {
  overdueAlerts: boolean;
  promiseAlerts: boolean;
  anomalyAlerts: boolean;
  recoverDrafts: boolean;
  fontScale: number;
  highContrast: boolean;
  reduceMotion: boolean;
  reduceTransparency: boolean;
  density: "compact" | "comfortable" | "spacious";
  mobileViews: ViewName[];
  favoriteViews: ViewName[];
}

const defaults: ExperiencePreferences = {
  overdueAlerts: true, promiseAlerts: true, anomalyAlerts: true,
  recoverDrafts: true, fontScale: 100, highContrast: false, reduceMotion: false,
  reduceTransparency: false, density: "comfortable",
  mobileViews: ["dashboard", "portfolio", "clients", "operations"],
  favoriteViews: ["dashboard", "portfolio"],
};

const navigationChoices: Array<{ id: ViewName; label: string }> = [
  { id: "dashboard", label: "Resumen" }, { id: "portfolio", label: "Cartera" },
  { id: "clients", label: "Clientes" }, { id: "operations", label: "Operación" },
  { id: "messages", label: "Mensajes" }, { id: "analytics", label: "Resultados" },
];

export function ExperienceControlCenter() {
  const { outbox } = useCobraClaroPortfolio();
  const { administrativeAudit, refreshWorkspace, configureNotificationPreferences } = useCobraClaroOperations();
  const { region, runtime, user } = useCobraClaroSession();
  const [preferences, setPreferences] = usePersistentObject(
    "cobraclaro:experience-preferences", defaults,
  );
  const [online, setOnline] = useState(() => navigator.onLine);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  useEffect(() => {
    document.documentElement.style.fontSize = `${preferences.fontScale}%`;
    document.documentElement.dataset.contrast = preferences.highContrast ? "high" : "standard";
    document.documentElement.dataset.motion = preferences.reduceMotion ? "reduced" : "full";
    document.documentElement.dataset.transparency = preferences.reduceTransparency ? "reduced" : "full";
    document.documentElement.dataset.density = preferences.density;
    window.dispatchEvent(new CustomEvent("cobraclaro:preferences", { detail: preferences }));
  }, [preferences]);
  const toggle = (key: keyof ExperiencePreferences) => {
    const next = { ...preferences, [key]: !preferences[key] };
    setPreferences(next);
    window.dispatchEvent(new CustomEvent("cobraclaro:preferences", { detail: next }));
  };
  return <>
    <section className="panel experience-center">
      <div className="advanced-heading"><div><span className="eyebrow">ALERTAS CONFIGURABLES</span>
        <h2>Preferencias de seguimiento</h2></div><BellRing /></div>
      {([['overdueAlerts', 'Facturas vencidas'], ['promiseAlerts', 'Promesas próximas o incumplidas'],
        ['anomalyAlerts', 'Anomalías financieras']] as const).map(([key, label]) =>
        <label className="preference-toggle" key={key}><span><strong>{label}</strong>
          <small>Centro de alertas y notificación del dispositivo</small></span>
          <input type="checkbox" checked={preferences[key]} onChange={() => toggle(key)} /></label>)}
      <button className="secondary-button" onClick={async () => {
        if (!("Notification" in window)) { setMessage("Este navegador no admite notificaciones."); return; }
        const permission = await Notification.requestPermission();
        setMessage(permission === "granted" ? "Notificaciones habilitadas en este dispositivo."
          : "El navegador no autorizó las notificaciones.");
      }}><Smartphone size={16} /> Activar notificaciones push</button>
      {runtime === "supabase" && configureNotificationPreferences && <button
        className="secondary-button" onClick={() => {
          const eventTypes = [preferences.overdueAlerts && "overdue_invoice",
            preferences.promiseAlerts && "broken_promise",
            preferences.anomalyAlerts && "financial_anomaly"].filter(Boolean) as string[];
          void configureNotificationPreferences(["in_app","email"], eventTypes.length
            ? eventTypes : ["critical_client"], "20:00", "08:00", region.timezone)
            .then(() => setMessage("Preferencias guardadas en el servidor."))
            .catch((error: unknown) => setMessage(error instanceof Error
              ? error.message : "No se guardaron las preferencias."));
        }}>Guardar preferencias en servidor</button>}
    </section>
    <section className="panel sync-control-center">
      <div className="advanced-heading"><div><span className="eyebrow">CONTINUIDAD OPERATIVA</span>
        <h2>Sincronización y recuperación</h2></div>{online ? <CloudCog /> : <WifiOff />}</div>
      <div className={`sync-state ${online ? "online" : "offline"}`}><span />
        <strong>{online ? "Conectado" : "Trabajando sin conexión"}</strong>
        <small>{outbox?.length ?? 0} cambios pendientes en la cola segura</small></div>
      <label className="preference-toggle"><span><strong>Recuperar borradores</strong>
        <small>Importaciones, mensajes y formularios incompletos</small></span>
        <input type="checkbox" checked={preferences.recoverDrafts}
          onChange={() => toggle("recoverDrafts")} /></label>
      <button className="secondary-button" disabled={!online} onClick={() => {
        setMessage("Sincronizando cambios pendientes…");
        void refreshWorkspace().then(() => setMessage("Workspace sincronizado correctamente."));
      }}><RefreshCw size={16} /> Sincronizar ahora</button>
      <small>{runtime === "supabase" ? "Actualizaciones en tiempo real activas" : "Simulación local"}
        {administrativeAudit[0] ? ` · última actividad ${new Date(administrativeAudit[0].createdAt).toLocaleTimeString()}` : ""}</small>
      <InstallAppControl />
    </section>
    <section className="panel accessibility-center">
      <div className="advanced-heading"><div><span className="eyebrow">ACCESIBILIDAD</span>
        <h2>Vista adaptada a ti</h2></div><Sparkles /></div>
      <label>Tamaño del texto <output>{preferences.fontScale}%</output>
        <input aria-label="Tamaño del texto" type="range" min="90" max="125" step="5"
          value={preferences.fontScale} onChange={(event) => setPreferences({
            ...preferences, fontScale: Number(event.target.value),
          })} /></label>
      <label className="preference-toggle"><span><strong>Contraste reforzado</strong></span>
        <input type="checkbox" checked={preferences.highContrast} onChange={() => toggle("highContrast")} /></label>
      <label className="preference-toggle"><span><strong>Reducir movimiento</strong></span>
        <input type="checkbox" checked={preferences.reduceMotion} onChange={() => toggle("reduceMotion")} /></label>
      <label className="preference-toggle"><span><strong>Reducir transparencias</strong>
        <small>Usa superficies opacas para facilitar la lectura.</small></span>
        <input type="checkbox" checked={preferences.reduceTransparency}
          onChange={() => toggle("reduceTransparency")} /></label>
      <fieldset className="density-selector">
        <legend>Densidad de información</legend>
        {(["compact", "comfortable", "spacious"] as const).map((density) => (
          <label key={density}>
            <input type="radio" name="workspace-density" value={density}
              checked={preferences.density === density}
              onChange={() => setPreferences({ ...preferences, density })} />
            <span>{density === "compact" ? "Compacta" : density === "spacious" ? "Amplia" : "Cómoda"}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="density-selector">
        <legend>Navegación móvil · elige cuatro</legend>
        {navigationChoices.map(({ id, label }) => {
          const selected = preferences.mobileViews.includes(id);
          return <label key={id}><input type="checkbox" checked={selected}
            disabled={!selected && preferences.mobileViews.length >= 4}
            onChange={() => setPreferences({ ...preferences, mobileViews: selected
              ? preferences.mobileViews.filter((view) => view !== id)
              : [...preferences.mobileViews, id] })} /><span>{label}</span></label>;
        })}
      </fieldset>
      <fieldset className="density-selector">
        <legend>Favoritos del menú</legend>
        {navigationChoices.map(({ id, label }) => {
          const selected = preferences.favoriteViews.includes(id);
          return <label key={id}><input type="checkbox" checked={selected}
            onChange={() => setPreferences({ ...preferences, favoriteViews: selected
              ? preferences.favoriteViews.filter((view) => view !== id)
              : [...preferences.favoriteViews, id].slice(-4) })} /><span>{label}</span></label>;
        })}
      </fieldset>
      <button className="secondary-button" onClick={() => window.dispatchEvent(
        new CustomEvent("cobraclaro:start-tour", { detail: { role: user?.role } }),
      )}>Iniciar recorrido para mi rol</button>
      <p>Los datos se conservan {region.retentionDays} días en {region.dataRegion}.</p>
    </section>
    {message && <p className="form-status" role="status">{message}</p>}
  </>;
}
