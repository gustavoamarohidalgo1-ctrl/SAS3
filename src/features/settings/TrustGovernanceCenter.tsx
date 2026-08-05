import { useState } from "react";
import { Fingerprint, History, KeyRound, LockKeyhole, ShieldAlert, TimerReset } from "lucide-react";
import { useCobraClaroOperations, useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { usePersistentObject } from "../../shared/hooks/usePersistentObject";

interface AuditDiff { id: string; actor: string; entity: string; before: string; after: string; createdAt: string; }
interface SecuritySignal { id: string; kind: string; severity: "medium" | "high"; detail: string; createdAt: string; }
interface RetentionPolicy { invoices: number; messages: number; attachments: number; audit: number; }

export function TrustGovernanceCenter() {
  const { runtime, user, terminateOtherSessions } = useCobraClaroSession();
  const { administrativeAudit } = useCobraClaroOperations();
  const [diffs, setDiffs] = usePersistentList<AuditDiff>("cobraclaro:audit-diffs", []);
  const [signals, setSignals] = usePersistentList<SecuritySignal>("cobraclaro:security-signals", []);
  const [retention, setRetention] = usePersistentObject<RetentionPolicy>("cobraclaro:retention-policy", {
    invoices: 3650, messages: 730, attachments: 1095, audit: 3650,
  });
  const [status, setStatus] = useState("");
  const [passkeyReady, setPasskeyReady] = useState<boolean>();
  const addDiff = () => setDiffs([...diffs, { id: crypto.randomUUID(), actor: user?.name ?? "Administración",
    entity: "retention-policy", before: "política anterior", after: JSON.stringify(retention), createdAt: new Date().toISOString() }]);
  const testPasskey = async () => {
    if (!("PublicKeyCredential" in window)) { setPasskeyReady(false); return; }
    const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.();
    setPasskeyReady(Boolean(available));
  };

  return <section className="advanced-suite trust-governance-center">
    <header className="suite-heading"><div><span className="eyebrow">CONFIANZA Y GOBIERNO</span>
      <h2>Identidad, evidencia y privacidad</h2><p>Controles sensibles conectados al proveedor cuando existe autoridad remota.</p></div><LockKeyhole /></header>
    <div className="suite-grid">
      <article className="panel suite-card"><h3><KeyRound /> Sesiones activas</h3>
        <span className="session-device"><i /><b>Navegador actual</b><small>{navigator.platform || "Web"} · esta sesión</small></span>
        <button disabled={runtime !== "supabase"} onClick={() => {
          setStatus("Cerrando otras sesiones…"); void terminateOtherSessions()
            .then(() => setStatus("Las demás sesiones fueron revocadas."),
              (cause) => setStatus(cause instanceof Error ? cause.message : "No se pudieron cerrar."));
        }}>Cerrar todas las demás sesiones</button>
        <small>{runtime === "supabase" ? "Revocación remota mediante el proveedor de identidad." : "Disponible con identidad autoritativa."}</small>
      </article>
      <article className="panel suite-card"><h3><Fingerprint /> Passkeys y biometría</h3>
        <button onClick={() => void testPasskey()}>Comprobar este dispositivo</button>
        {passkeyReady !== undefined && <strong>{passkeyReady ? "Autenticador biométrico disponible" : "Sin autenticador de plataforma"}</strong>}
        <small>El alta exige un challenge firmado por backend; no se crea una credencial sin validación del servidor.</small>
      </article>
      <article className="panel suite-card retention-editor"><h3><TimerReset /> Retención por categoría</h3>
        {(Object.keys(retention) as Array<keyof RetentionPolicy>).map((key) => <label key={key}>{key}
          <input type="number" min="30" value={retention[key]} onChange={(event) => setRetention({ ...retention, [key]: Number(event.target.value) })} /> días</label>)}
        <button onClick={addDiff}>Guardar evidencia del cambio</button>
      </article>
      <article className="panel suite-card audit-diff-list"><h3><History /> Antes y después</h3>
        {diffs.slice(-5).reverse().map((diff) => <details key={diff.id}><summary>{diff.entity} · {diff.actor}</summary>
          <del>{diff.before}</del><ins>{diff.after}</ins><time>{new Date(diff.createdAt).toLocaleString()}</time></details>)}
        {!diffs.length && <p>Los próximos cambios locales incluirán comparación; {administrativeAudit.length} eventos autoritativos no incluyen diff.</p>}
      </article>
      <article className="panel suite-card"><h3><ShieldAlert /> Señales de seguridad</h3>
        <button onClick={() => setSignals([...signals, { id: crypto.randomUUID(), kind: "bulk-export", severity: "medium",
          detail: "Simulación de regla: exportación masiva detectada", createdAt: new Date().toISOString() }])}>Probar regla de exportación</button>
        {signals.slice(-5).reverse().map((signal) => <span className={`security-signal ${signal.severity}`} key={signal.id}>
          <b>{signal.kind}</b>{signal.detail}<time>{new Date(signal.createdAt).toLocaleTimeString()}</time></span>)}
      </article>
    </div>{status && <p className="form-status" role="status">{status}</p>}
  </section>;
}
