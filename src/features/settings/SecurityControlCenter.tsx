import { useState } from "react";
import { KeyRound, Laptop, Scale, ShieldCheck, Trash2 } from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import { usePersistentObject } from "../../shared/hooks/usePersistentObject";
import type { Permission } from "../../modules/identity/domain/permissions";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";
import { LocalDraftNotice } from "../../shared/components/LocalDraftNotice";
import { ConnectedFinancialControls } from "./ConnectedFinancialControls";

interface ApprovalPolicy { enabled: boolean; threshold: number; }
interface RoleTemplate { id: string; name: string; permissions: Permission[]; }
const permissionOptions: Array<[Permission, string]> = [
  ["payment:register", "Registrar pagos"], ["invoice:cancel", "Anular facturas"],
  ["portfolio:import", "Importar cartera"], ["message:send", "Enviar mensajes"],
  ["client:manage", "Administrar clientes"], ["team:manage", "Administrar equipo"],
];

export function SecurityControlCenter() {
  const persistenceScope = usePersistenceScope();
  const roleTemplatesKey = scopedStorageKey(
    "cobraclaro:role-templates",
    persistenceScope,
  );
  const { user, region, runtime } = useCobraClaroSession();
  const { administrativeAudit } = useCobraClaroOperations();
  const [policy, setPolicy] = usePersistentObject<ApprovalPolicy>(
    "cobraclaro:approval-policy", { enabled: true, threshold: 10_000 },
  );
  const [roles, setRoles] = useState<RoleTemplate[]>(() => {
    try { return JSON.parse(window.localStorage?.getItem(roleTemplatesKey) ?? "[]"); }
    catch { return []; }
  });
  const [roleName, setRoleName] = useState("");
  const [permissions, setPermissions] = useState<Permission[]>(["payment:register"]);
  const [sessions, setSessions] = useState(() => [{
    id: "current", label: navigator.userAgent.includes("Mobile") ? "Dispositivo móvil" : "Navegador actual",
    detail: `${navigator.platform || "Web"} · sesión actual`, current: true,
  }]);
  const saveRoles = (next: RoleTemplate[]) => {
    setRoles(next);
    try { window.localStorage?.setItem(roleTemplatesKey, JSON.stringify(next)); }
    catch { /* La plantilla local es opcional. */ }
  };
  return <>
    {runtime === "supabase" && <LocalDraftNotice>
      Las políticas de aprobación y plantillas de rol requieren identidad,
      separación de funciones y auditoría del servidor; los borradores locales
      se ocultan en producción.
    </LocalDraftNotice>}
    {runtime === "local" && <section className="panel approval-policy-panel">
      <div className="advanced-heading"><div><span className="eyebrow">DOBLE CONTROL</span>
        <h2>Aprobación de operaciones críticas</h2></div><ShieldCheck /></div>
      <label className="preference-toggle"><span><strong>Solicitar segundo aprobador</strong>
        <small>Pagos masivos que superen el umbral</small></span>
        <input type="checkbox" checked={policy.enabled}
          onChange={(event) => setPolicy({ ...policy, enabled: event.target.checked })} /></label>
      <label>Umbral en {region.currency}<input type="number" min="0" step="500"
        value={policy.threshold} onChange={(event) => setPolicy({
          ...policy, threshold: Number(event.target.value),
        })} /></label>
      <small>Este umbral es solo un borrador de diseño y no autoriza operaciones.</small>
    </section>}
    <section className="panel session-panel">
      <div className="advanced-heading"><div><span className="eyebrow">SESIONES Y DISPOSITIVOS</span>
        <h2>Accesos activos</h2></div><Laptop /></div>
      {sessions.map((session) => <article key={session.id}><Laptop size={17} /><div>
        <strong>{session.label}</strong><small>{session.detail}</small></div>
        <button disabled={session.current} onClick={() => setSessions(
          sessions.filter((item) => item.id !== session.id),
        )}>{session.current ? "Esta sesión" : "Cerrar"}</button></article>)}
      <small>El cierre remoto completo se aplica cuando el proveedor de identidad expone sesiones por dispositivo.</small>
    </section>
    {runtime === "local" && <section className="panel role-template-panel">
      <div className="advanced-heading"><div><span className="eyebrow">PERMISOS PERSONALIZADOS</span>
        <h2>Plantillas de rol</h2></div><KeyRound /></div>
      {roles.map((role) => <article key={role.id}><div><strong>{role.name}</strong>
        <small>{role.permissions.length} permisos</small></div>
        <button aria-label={`Eliminar plantilla ${role.name}`}
          onClick={() => saveRoles(roles.filter((item) => item.id !== role.id))}><Trash2 size={14} /></button></article>)}
      <label>Nombre<input value={roleName} onChange={(event) => setRoleName(event.target.value)}
        placeholder="Ej. Supervisor regional" /></label>
      <div className="permission-grid">{permissionOptions.map(([permission, label]) =>
        <label key={permission}><input type="checkbox" checked={permissions.includes(permission)}
          onChange={(event) => setPermissions(event.target.checked
            ? [...permissions, permission] : permissions.filter((item) => item !== permission))} />{label}</label>)}</div>
      <button className="secondary-button" disabled={!roleName.trim()} onClick={() => {
        saveRoles([...roles, { id: crypto.randomUUID(), name: roleName.trim(), permissions }]);
        setRoleName("");
      }}>Guardar plantilla</button>
      <small>Las plantillas ayudan a diseñar permisos; la asignación autoritativa mantiene los roles del servidor.</small>
    </section>}
    <ConnectedFinancialControls view="security" />
    <section className="panel audit-compare-panel">
      <div className="advanced-heading"><div><span className="eyebrow">COMPARADOR DE AUDITORÍA</span>
        <h2>Últimos cambios</h2></div><Scale /></div>
      {administrativeAudit.slice(0, 6).map((entry) => <article key={entry.id}>
        <div><strong>{entry.action}</strong><small>{entry.actorName}</small></div>
        <span><b>{entry.entityType}</b><small>ID {entry.entityId}</small></span>
        <time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString(region.locale)}</time>
      </article>)}
      {!administrativeAudit.length && <p>No hay cambios que comparar.</p>}
      <small>Los valores anterior/nuevo aparecerán cuando el evento autoritativo incluya el diff.</small>
    </section>
    <p className="security-owner-note">Políticas visibles para {user?.name ?? "la administración"}.</p>
  </>;
}
