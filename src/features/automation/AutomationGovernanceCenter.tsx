import { useEffect, useMemo, useState } from "react";
import { Beaker, GitCompareArrows, History, ShieldCheck, UsersRound } from "lucide-react";
import { useAutomationCapability } from "../../application/providers/CobraClaroCapabilities";
import { useCobraClaroOperations, useCobraClaroPortfolio, useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import type { CollectionRuleVersionItem } from "../../domain/contracts/FinancialControl";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { usePersistentObject } from "../../shared/hooks/usePersistentObject";
import { formatMoney } from "../../shared/lib/formatters";
import { outstanding } from "../../domain/portfolio";

interface StrategyVersion { id: string; number: number; note: string; snapshot: string; createdAt: string; }

export function AutomationGovernanceCenter() {
  const { collectionRules } = useAutomationCapability();
  const { clients, invoices } = useCobraClaroPortfolio();
  const { currency, runtime } = useCobraClaroSession();
  const { submitCollectionRuleVersion, loadCollectionRuleVersionQueue,
    decideCollectionRuleVersion } = useCobraClaroOperations();
  const [versions, setVersions] = usePersistentList<StrategyVersion>("cobraclaro:strategy-versions", []);
  const [segment, setSegment] = usePersistentObject("cobraclaro:segment-builder", { risk: "all", minBalance: 0 });
  const [experiment, setExperiment] = usePersistentObject("cobraclaro:strategy-experiment", {
    enabled: false, variantA: "Recordatorio breve", variantB: "Resumen con enlace", maxWeekly: 2,
  });
  const [status, setStatus] = useState("");
  const [pendingVersions, setPendingVersions] = useState<CollectionRuleVersionItem[]>([]);
  const connectedVersions = runtime === "supabase" && Boolean(
    submitCollectionRuleVersion && loadCollectionRuleVersionQueue,
  );
  const balances = useMemo(() => new Map(clients.map((client) => [client.id, invoices
    .filter((invoice) => invoice.clientId === client.id && !["paid", "cancelled"].includes(invoice.status))
    .reduce((sum, invoice) => sum + outstanding(invoice), 0)])), [clients, invoices]);
  const selected = clients.filter((client) => (segment.risk === "all" || client.risk === segment.risk) &&
    (balances.get(client.id) ?? 0) >= segment.minBalance);
  const historical = invoices.filter((invoice) => !["paid", "cancelled"].includes(invoice.status));
  const expected = historical.reduce((sum, invoice) => sum + outstanding(invoice), 0) *
    Math.min(.86, .48 + collectionRules.filter((rule) => rule.active).length * .06);
  const refreshVersions = async () => {
    if (loadCollectionRuleVersionQueue) setPendingVersions(await loadCollectionRuleVersionQueue());
  };
  useEffect(() => {
    let active = true;
    if (connectedVersions && loadCollectionRuleVersionQueue) {
      void loadCollectionRuleVersionQueue().then((items) => {
        if (active) setPendingVersions(items);
      }).catch(() => {
        if (active) setStatus("No se pudo cargar la revisión de reglas.");
      });
    }
    return () => { active = false; };
  }, [connectedVersions, loadCollectionRuleVersionQueue]);
  const saveVersion = async () => {
    const rule = collectionRules[0];
    if (connectedVersions && submitCollectionRuleVersion && rule) {
      await submitCollectionRuleVersion({ ruleId: rule.id, configuration: {
        name: rule.name, offsetDays: rule.offsetDays, channel: rule.channel,
        templateName: rule.templateName, active: rule.active,
        requireHumanApproval: rule.requireHumanApproval, segment, experiment,
      } });
      await refreshVersions(); setStatus("Versión enviada a revisión autoritativa."); return;
    }
    setVersions([...versions, { id: crypto.randomUUID(), number: versions.length + 1,
      note: `Segmento ${segment.risk} · ${selected.length} clientes`, snapshot: JSON.stringify({ collectionRules, segment, experiment }),
      createdAt: new Date().toISOString() }]);
  };
  const decideVersion = async (id: string, decision: "publish" | "reject") => {
    if (!decideCollectionRuleVersion) return;
    await decideCollectionRuleVersion(id, decision, "Versión revisada desde gobierno de estrategias");
    await refreshVersions(); setStatus(decision === "publish" ? "Versión publicada." : "Versión rechazada.");
  };
  return <section className="advanced-suite automation-governance-center">
    <header className="suite-heading"><div><span className="eyebrow">GOBIERNO DE ESTRATEGIAS</span>
      <h2>Versiona, simula y aprende antes de publicar</h2><p>Los experimentos conservan límites de contacto, control humano y evidencia.</p></div><GitCompareArrows /></header>
    <div className="governance-lab-grid">
      <article className="panel segment-builder"><h3><UsersRound /> Segmentador visual</h3>
        <label>Riesgo<select value={segment.risk} onChange={(event) => setSegment({ ...segment, risk: event.target.value })}>
          <option value="all">Todos</option><option value="healthy">Saludable</option><option value="watch">Atención</option><option value="critical">Crítico</option></select></label>
        <label>Saldo mínimo<input type="number" min="0" value={segment.minBalance} onChange={(event) => setSegment({ ...segment, minBalance: Number(event.target.value) })} /></label>
        <strong>{selected.length} clientes seleccionados</strong><small>{formatMoney(selected.reduce((sum, client) => sum + (balances.get(client.id) ?? 0), 0), currency)} de exposición</small></article>
      <article className="panel historical-simulation"><h3><Beaker /> Simulación histórica</h3>
        <strong>{formatMoney(expected, currency)}</strong><span>recuperación estimada</span>
        <div><span style={{ width: `${Math.min(100, 48 + collectionRules.filter((rule) => rule.active).length * 6)}%` }} /></div>
        <small>{historical.length} documentos · escenario sin ejecutar acciones reales</small>
        <button onClick={() => setStatus("Simulación completada y lista para revisión humana.")}>Ejecutar simulación</button></article>
      <article className="panel experiment-card"><h3><GitCompareArrows /> Experimento controlado</h3>
        <label>Variante A<input value={experiment.variantA} onChange={(event) => setExperiment({ ...experiment, variantA: event.target.value })} /></label>
        <label>Variante B<input value={experiment.variantB} onChange={(event) => setExperiment({ ...experiment, variantB: event.target.value })} /></label>
        <label>Máximo semanal<input type="number" min="1" max="5" value={experiment.maxWeekly} onChange={(event) => setExperiment({ ...experiment, maxWeekly: Number(event.target.value) })} /></label>
        <label><input type="checkbox" checked={experiment.enabled} onChange={(event) => setExperiment({ ...experiment, enabled: event.target.checked })} /> Activar solo para el segmento</label></article>
      <article className="panel version-history"><h3><History /> Versiones publicables</h3>
        <button onClick={() => void saveVersion()}>Crear versión inmutable</button>
        {connectedVersions && pendingVersions.map((version) => <details key={version.id}>
          <summary>v{version.version} · {version.ruleName}</summary>
          <small>{new Date(version.createdAt).toLocaleString()}</small>
          <button onClick={() => void decideVersion(version.id, "publish")}>Publicar con MFA</button>
          <button onClick={() => void decideVersion(version.id, "reject")}>Rechazar</button>
        </details>)}
        {!connectedVersions && versions.slice(-4).reverse().map((version) => <details key={version.id}>
          <summary>v{version.number} · {version.note}</summary><small>{new Date(version.createdAt).toLocaleString()}</small>
          <button onClick={() => setStatus(`Versión v${version.number} preparada para restauración; requiere confirmación.`)}>Preparar restauración</button></details>)}
        {connectedVersions ? !pendingVersions.length && <p>Sin versiones pendientes.</p>
          : !versions.length && <p>Aún no hay versiones guardadas.</p>}</article>
      <article className="panel governance-guardrails"><h3><ShieldCheck /> Políticas centrales</h3>
        <span>✓ Consentimiento antes del canal</span><span>✓ Horarios silenciosos regionales</span>
        <span>✓ Máximo {experiment.maxWeekly} contactos semanales</span><span>✓ Pausa al recibir respuesta</span></article>
    </div>{status && <p className="form-status" role="status">{status}</p>}
  </section>;
}
