import { useEffect, useState } from "react";
import { Fingerprint, ShieldAlert } from "lucide-react";
import { useCobraClaroOperations, useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import type { FinancialOperationsConsole } from "../../domain/contracts/FinancialControl";

export function ConnectedFinancialControls({ view }: { view: "security" | "reliability" }) {
  const { runtime } = useCobraClaroSession();
  const { loadFinancialOperationsConsole } = useCobraClaroOperations();
  const [data, setData] = useState<FinancialOperationsConsole>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (runtime !== "supabase" || !loadFinancialOperationsConsole) return undefined;
    const timer = window.setTimeout(() => void loadFinancialOperationsConsole()
      .then(setData).catch((cause: unknown) => setError(cause instanceof Error
        ? cause.message : "Control financiero no disponible.")), 0);
    return () => window.clearTimeout(timer);
  }, [loadFinancialOperationsConsole, runtime]);
  if (runtime !== "supabase" || !loadFinancialOperationsConsole) return null;
  if (view === "security") return <section className="panel adaptive-financial-security">
    <div className="advanced-heading"><div><span className="eyebrow">SEGURIDAD FINANCIERA</span>
      <h2>Políticas adaptativas autoritativas</h2></div><Fingerprint /></div>
    {data?.policies.map((policy) => <article key={policy.id}><div><strong>{policy.name}</strong>
      <small>{policy.operation} · {policy.role ?? "todos los roles"}</small></div>
      <span>{policy.requireAal2 ? "MFA AAL2" : "Sesión vigente"}{policy.amountLimit != null ? ` · límite ${policy.amountLimit} ${policy.currency ?? ""}` : ""}</span></article>)}
    {!data?.policies.length && <p>{error ?? "No hay políticas financieras activas."}</p>}
    <small>Passkeys, huellas de sesión y claves KMS se guardan únicamente como referencias no secretas.</small>
  </section>;
  return <section className="panel provider-circuit-status">
    <div className="advanced-heading"><div><span className="eyebrow">RESILIENCIA FINANCIERA</span>
      <h2>Circuitos e incidentes</h2></div><ShieldAlert /></div>
    {data?.providers.map((provider) => <article key={provider.providerKey}><div><strong>{provider.providerKey}</strong>
      <small>{provider.consecutiveFailures} fallos consecutivos</small></div><span className={`status-badge ${provider.state}`}>{provider.state}</span></article>)}
    {data?.incidents.slice(0, 5).map((incident) => <article key={incident.id}><div><strong>{incident.summary}</strong>
      <small>{incident.type}</small></div><span className={`status-badge ${incident.severity}`}>{incident.status}</span></article>)}
    {!data?.providers.length && !data?.incidents.length && <p>{error ?? "Sin circuitos degradados ni incidentes abiertos."}</p>}
  </section>;
}
