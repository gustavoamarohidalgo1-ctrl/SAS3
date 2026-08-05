import { useCallback, useEffect, useState } from "react";
import { Accessibility, BrainCircuit, BriefcaseBusiness, Landmark, MessagesSquare, RefreshCw, ShieldAlert } from "lucide-react";
import { useCobraClaroOperations, useCobraClaroPortfolio, useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import type { StrategicExpansionConsole } from "../../domain/contracts/OperationalPlatform";

const commandKey = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
const isoAfter = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const dateAfter = (date: string, days: number) => new Date(new Date(`${date}T12:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);

export function StrategicExpansionCenter() {
  const { runtime, today, currency } = useCobraClaroSession();
  const { clients } = useCobraClaroPortfolio();
  const actions = useCobraClaroOperations();
  const { loadStrategicExpansionConsole, configureStrategicCapability, requestStrategicOperation, decideStrategicRequest } = actions;
  const [data, setData] = useState<StrategicExpansionConsole>();
  const [busy, setBusy] = useState(""); const [message, setMessage] = useState("");
  const [financialType, setFinancialType] = useState("treasury_exposure");
  const [privacyType, setPrivacyType] = useState("legal_hold");
  const [securityType, setSecurityType] = useState("incident_room");
  const [productType, setProductType] = useState("feature_usage");
  const [workforceType, setWorkforceType] = useState("capacity");
  const [connectorType, setConnectorType] = useState("voice");

  const load = useCallback(async () => {
    if (!loadStrategicExpansionConsole) return;
    setBusy("load");
    try { setData(await loadStrategicExpansionConsole()); setMessage(""); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : "No se pudo cargar la expansión estratégica."); }
    finally { setBusy(""); }
  }, [loadStrategicExpansionConsole]);

  useEffect(() => { if (runtime !== "supabase") return undefined; const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load, runtime]);
  useEffect(() => {
    const profile = data?.accessibility; if (!profile) return;
    const root = document.documentElement; root.dataset.accessibility = profile.mode;
    root.style.fontSize = `${profile.fontScale}%`; root.dataset.highContrast = String(profile.highContrast);
    root.dataset.reducedMotion = String(profile.reducedMotion); root.dataset.enhancedFocus = String(profile.enhancedFocus);
  }, [data?.accessibility]);

  async function run(id: string, action: () => Promise<unknown>, success: string) {
    setBusy(id); setMessage("");
    try { await action(); setMessage(success); await load(); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : "La operación no se completó."); }
    finally { setBusy(""); }
  }
  if (runtime !== "supabase" || !loadStrategicExpansionConsole || !configureStrategicCapability || !requestStrategicOperation || !decideStrategicRequest) return null;
  const client = clients[0];
  const configure = (id: string, capability: string, config: Record<string, unknown>, success: string) => run(id, () => configureStrategicCapability(capability, config), success);
  const request = (id: string, operation: string, payload: Record<string, unknown>, success: string) => run(id, () => requestStrategicOperation(operation, payload, commandKey(id)), success);

  return <section className="advanced-suite strategic-expansion-center">
    <header className="suite-heading"><div><span className="eyebrow">EXPANSIÓN ESTRATÉGICA</span><h2>Casos, comunicaciones, inteligencia y seguridad verificables</h2>
      <p>La consola registra autoridad y evidencia; conectores externos permanecen en sandbox hasta su certificación.</p></div>
      <button className="secondary-button" disabled={busy === "load"} onClick={() => void load()}><RefreshCw size={17} /> Actualizar</button></header>
    {message && <p className="form-status" role="status">{message}</p>}
    {data && <div className="strategic-summary">
      <span><strong>{data.cases.length}</strong> casos abiertos</span><span><strong>{data.financial.length}</strong> estrategias financieras</span>
      <span><strong>{data.intelligence.length}</strong> señales de datos</span><span><strong>{data.privacyControls.length}</strong> controles privados</span>
      <span><strong>{data.securityOperations.length}</strong> operaciones SecOps</span><span><strong>{data.productRecords.length}</strong> cambios de producto</span>
    </div>}
    <div className="suite-grid strategic-expansion-grid">
      <article className="panel suite-card"><h3><BriefcaseBusiness /> Gemelo y casos</h3><p>Coordina cobranza compleja, riesgo de promesa, relaciones y visita de campo sin exponer identificadores en el grafo.</p>
        <button disabled={!client || busy === "case"} onClick={() => client && void configure("case", "case", { clientId: client.id, caseType: "promise_risk", title: `Riesgo de promesa · ${client.name}`, riskScore: 72, participants: [], evidenceLinks: [], slaDueAt: isoAfter(2) }, "Caso estratégico creado con SLA.")}>Crear caso de riesgo</button>
        <button className="secondary-button" disabled={!client || busy === "visit"} onClick={() => client && void request("visit", "field_visit", { clientId: client.id, scheduledAt: isoAfter(1) }, "Visita de campo programada sin geolocalización precisa.")}>Programar visita</button>
        <button className="secondary-button" disabled={!client || busy === "graph"} onClick={() => client && void run("graph", async () => { const digest = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))).map((byte) => byte.toString(16).padStart(2, "0")).join(""); await configureStrategicCapability("relationship", { fromType: "client", fromKeyHash: await digest(client.id), toType: "company", toKeyHash: await digest(client.name.toLowerCase()), relationType: "represents", confidence: 0.8, sourceReferences: ["workspace-client"] }); }, "Relación candidata registrada con claves hash.")}>Proponer relación</button>
        {data?.cases.slice(0, 2).map((item) => <span className="record-list" key={item.id}><b>{item.title}</b><small>{item.type} · riesgo {item.riskScore ?? "sin evaluar"} · {item.status}</small></span>)}
      </article>

      <article className="panel suite-card"><h3><MessagesSquare /> Voz, correo y calendario</h3><p>Referencia proveedores y credenciales administradas. Transcripciones, calidad multilingüe y QR ingresan sólo mediante evidencia de servicio.</p>
        <label>Conector<select value={connectorType} onChange={(event) => setConnectorType(event.target.value)}><option value="voice">Voz</option><option value="email">Correo</option><option value="calendar">Calendario</option></select></label>
        <button disabled={busy === "connector"} onClick={() => void configure("connector", "communication_connector", { connectorType, providerKey: `${connectorType}-sandbox`, providerReference: `provider://${connectorType}/sandbox`, credentialReference: `vault://${connectorType}-credential`, capabilities: connectorType === "voice" ? ["transcript", "multilingual_quality"] : connectorType === "email" ? ["thread_ingestion", "payment_qr"] : ["commitment_sync"] }, "Conector guardado en sandbox; aún no está activado.")}>Registrar referencia sandbox</button>
        {data?.connectors.map((item) => <span className="record-list" key={item.id}><b>{item.type} · {item.providerKey}</b><small>{item.status} · {item.capabilities.join(", ")}</small></span>)}
      </article>

      <article className="panel suite-card"><h3><Landmark /> Tesorería y crédito</h3><label>Operación<select value={financialType} onChange={(event) => setFinancialType(event.target.value)}>{["treasury_exposure","receivable_offset","guarantee","charge_policy","credit_limit_review","balance_confirmation","three_way_match"].map((type) => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</select></label>
        <button disabled={busy === "financial"} onClick={() => void request("financial", "financial_strategy", { recordType: financialType, entityType: client ? "client" : "portfolio", entityId: client?.id, amount: 1000, currency, configuration: { source: "manual-review", multiCurrency: true }, effectiveFrom: new Date().toISOString(), effectiveTo: isoAfter(30) }, "Estrategia financiera enviada a aprobación separada.")}>Solicitar revisión financiera</button>
        {data?.financial.filter((item) => item.status === "pending").slice(0, 2).map((item) => <span className="record-list" key={item.id}><b>{item.type}</b><small>{item.status}</small><button onClick={() => void run(`financial-${item.id}`, () => decideStrategicRequest("financial", item.id, "approve"), "Estrategia aprobada por un segundo responsable.")}>Aprobar</button></span>)}
      </article>

      <article className="panel suite-card"><h3><BrainCircuit /> Inteligencia y simulación</h3><p>Consolida linaje, frescura, calidad de modelos, entidades duplicadas, consultas naturales y narrativas con fuentes.</p>
        <button disabled={busy === "simulation"} onClick={() => void request("simulation", "policy_simulation", { policyType: "collection", policyKey: `collection-${today}`, configuration: { maxContacts: 4, bestContactTime: true }, from: `${today.slice(0, 4)}-01-01`, to: today }, "Simulación histórica encolada; no se interpretará como causal.")}>Simular política / gemelo</button>
        {data?.simulations.slice(0, 2).map((item) => <span className="record-list" key={item.id}><b>{item.key}</b><small>{item.status} · causal: {String(item.metrics?.causal ?? false)}</small></span>)}
        {data?.intelligence.slice(0, 2).map((item) => <span className="record-list" key={item.id}><b>{item.type}</b><small>{item.reference} · {item.status}</small></span>)}
      </article>

      <article className="panel suite-card"><h3><ShieldAlert /> Privacidad y SecOps</h3><label>Control<select value={privacyType} onChange={(event) => setPrivacyType(event.target.value)}>{["legal_hold","ediscovery","tokenization","dynamic_masking","high_volume_access"].map((type) => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</select></label>
        <button disabled={busy === "privacy"} onClick={() => void request("privacy", "privacy_security", { controlType: privacyType, targetType: "portfolio", targetReference: "current", configuration: { reason: "controlled-review", leastPrivilege: true }, expiresAt: isoAfter(30) }, "Control de privacidad enviado a aprobación separada.")}>Solicitar control</button>
        <label>Seguridad<select value={securityType} onChange={(event) => setSecurityType(event.target.value)}>{["exfiltration_signal","vulnerability","incident_room","policy_validation"].map((type) => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</select></label>
        <button className="secondary-button" disabled={busy === "security"} onClick={() => void request("security", "security_operation", { recordType: securityType, severity: securityType === "incident_room" ? "high" : "medium", title: `${securityType.replaceAll("_", " ")} · revisión`, details: { source: "manual-control-plane", evidenceRequired: true } }, "Operación de seguridad abierta con evidencia requerida.")}>Abrir operación SecOps</button>
      </article>

      <article className="panel suite-card"><h3><Accessibility /> Operación, producto y AAA</h3><label>Plan de personal<select value={workforceType} onChange={(event) => setWorkforceType(event.target.value)}>{["capacity","shift","routing","service_objective"].map((type) => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</select></label>
        <button disabled={busy === "workforce"} onClick={() => void configure("workforce", "workforce_plan", { planType: workforceType, name: `${workforceType} mensual`, segmentKey: "portfolio", from: today, to: dateAfter(today, 30), configuration: { workloadAware: true, objectiveMinutes: 240 } }, "Plan de capacidad y nivel de servicio guardado.")}>Guardar plan</button>
        <label>Evolución de producto<select value={productType} onChange={(event) => setProductType(event.target.value)}>{["feature_usage","feedback","country_config","maintenance","tenant_migration","chaos","release_comparison"].map((type) => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</select></label>
        <button className="secondary-button" disabled={busy === "product"} onClick={() => void configure("product", "product_record", { recordType: productType, recordKey: `${productType}-${today}`, configuration: { evidenceRequired: true, businessMetrics: ["recovery_rate", "operator_time"] }, status: "draft" }, "Registro de producto creado; requiere evidencia antes de completarse.")}>Registrar evolución</button>
        <button className="secondary-button" disabled={busy === "aaa"} onClick={() => void configure("aaa", "accessibility", { mode: "aaa", fontScale: 115, highContrast: true, reducedMotion: true, enhancedFocus: true, dyslexiaFriendly: false, screenReaderOptimization: true }, "Perfil AAA aplicado y sincronizado.")}>Activar perfil AAA</button>
      </article>
    </div>
  </section>;
}
