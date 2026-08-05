import { useCallback, useEffect, useState } from "react";
import { Accessibility, BadgeDollarSign, BellRing, Bot, Boxes, RefreshCw, ShieldCheck } from "lucide-react";
import { useCobraClaroOperations, useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import type { NextEvolutionConsole } from "../../domain/contracts/OperationalPlatform";
import { formatMoney } from "../../shared/lib/formatters";

const commandKey = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
const futureDate = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

export function NextEvolutionCenter() {
  const { runtime, currency, region, today } = useCobraClaroSession();
  const actions = useCobraClaroOperations();
  const { loadNextEvolutionConsole, configureNextEvolution, requestNextEvolution, decideNextEvolution, decideStrategicRequest, requestStrategicOperation } = actions;
  const [data, setData] = useState<NextEvolutionConsole>(); const [busy, setBusy] = useState(""); const [message, setMessage] = useState("");
  const [providerType, setProviderType] = useState("voice"); const [policyType, setPolicyType] = useState("contact");
  const [modelReview, setModelReview] = useState("drift"); const [query, setQuery] = useState("Muéstrame promesas en riesgo");

  const load = useCallback(async () => {
    if (!loadNextEvolutionConsole) return; setBusy("load");
    try { setData(await loadNextEvolutionConsole()); setMessage(""); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : "No se pudo cargar el centro de evolución."); }
    finally { setBusy(""); }
  }, [loadNextEvolutionConsole]);
  useEffect(() => { if (runtime !== "supabase") return undefined; const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load, runtime]);

  async function run(id: string, action: () => Promise<unknown>, success: string) {
    setBusy(id); setMessage(""); try { await action(); setMessage(success); await load(); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : "La operación no se completó."); } finally { setBusy(""); }
  }
  if (runtime !== "supabase" || !loadNextEvolutionConsole || !configureNextEvolution || !requestNextEvolution || !decideNextEvolution) return null;
  const configure = (id: string, capability: string, config: Record<string, unknown>, success: string) => run(id, () => configureNextEvolution(capability, config), success);
  const request = (id: string, operation: string, payload: Record<string, unknown>, success: string) => run(id, () => requestNextEvolution(operation, payload, commandKey(id)), success);
  const decide = (item: NextEvolutionConsole["approvals"][number]) => run(`approve-${item.id}`, async () => {
    if (item.type === "financial_strategy" && decideStrategicRequest) await decideStrategicRequest("financial", item.id, "approve");
    else if (item.type === "privacy_security" && decideStrategicRequest) await decideStrategicRequest("privacy_security", item.id, "approve");
    else await decideNextEvolution(item.type as "activation" | "policy" | "model" | "marketplace" | "country" | "forecast", item.id, "approve");
  }, "Solicitud aprobada por autoridad separada.");

  return <section className="advanced-suite next-evolution-center"><header className="suite-heading"><div><span className="eyebrow">PRÓXIMA EVOLUCIÓN</span>
    <h2>Activación, decisiones y operación empresarial en un solo control plane</h2><p>Las recomendaciones explican su evidencia y ningún proveedor o auditoría externa se declara activo sin certificación.</p></div>
    <button className="secondary-button" disabled={busy === "load"} onClick={() => void load()}><RefreshCw size={17}/> Actualizar</button></header>
    {message && <p className="form-status" role="status">{message}</p>}
    {data && <div className="next-executive-summary"><span><strong>{data.executive.pendingApprovals}</strong> aprobaciones</span><span><strong>{data.executive.openAlerts}</strong> alertas</span>
      <span><strong>{data.executive.openCases}</strong> casos</span><span><strong>{data.executive.overdueCount}</strong> facturas vencidas</span>
      <span><strong>{formatMoney(data.executive.overdueAmount,currency)}</strong> exposición</span><span><strong>{data.recommendations.length}</strong> recomendaciones</span></div>}
    <div className="suite-grid next-evolution-grid">
      <article className="panel suite-card"><h3><ShieldCheck/> Activación y aprobaciones</h3><p>Checklist, prueba sandbox, evidencia firmada y aprobación dual antes de producción.</p>
        <label>Proveedor<select value={providerType} onChange={(event) => setProviderType(event.target.value)}>{["voice","email","calendar","payments","erp","identity"].map((type) => <option key={type}>{type}</option>)}</select></label>
        <button disabled={busy === "activation"} onClick={() => void configure("activation","activation",{ capabilityKey:`${providerType}_provider`,providerKey:`${providerType}-sandbox`,environment:"sandbox",checklist:["contract","security","connectivity","rollback"],requiredEvidence:["probe","consent","recovery"],credentialReference:`vault://${providerType}-managed` },"Activación creada en borrador; falta evidencia real.")}>Crear checklist de activación</button>
        {data?.approvals.slice(0,4).map((item) => <span className="next-record" key={`${item.type}-${item.id}`}><b>{item.label}</b><small>{item.type} · {item.status}</small><button disabled={busy===`approve-${item.id}`} onClick={() => void decide(item)}>Aprobar</button></span>)}
      </article>

      <article className="panel suite-card"><h3><BellRing/> Alertas y casos</h3><p>Promesas, SLA, conectores, privacidad, calidad y seguridad convergen sin duplicar eventos.</p>
        {data?.alerts.slice(0,5).map((item) => <span className="next-record" key={item.id}><b>{item.title}</b><small>{item.severity} · {item.detail}</small>{item.status==="open"&&<button onClick={() => void request(`alert-${item.id}`,"alert_transition",{alertId:item.id,action:"acknowledge"},"Alerta reconocida con actor y fecha.")}>Reconocer</button>}</span>)}
        {data?.alerts.length===0 && <small>El worker no detectó alertas abiertas.</small>}
        {data?.cases.slice(0,2).map((item) => <span className="next-record" key={item.id}><b>{item.title}</b><small>{item.type} · {item.events} eventos · {item.status}</small><button onClick={() => void request(`case-${item.id}`,"case_event",{caseId:item.id,eventType:"note",detail:{note:"Seguimiento documentado desde la bandeja unificada."}},"Nota añadida al expediente.")}>Añadir nota</button></span>)}
        {data?.incidents.slice(0,2).map((item) => <span className="next-record" key={item.id}><b>{item.title}</b><small>{item.severity} · {item.events} eventos · {item.status}</small><button onClick={() => void request(`incident-${item.id}`,"incident_event",{incidentId:item.id,eventType:"note",detail:{note:"Seguimiento manual desde el control plane."}},"Evento añadido al timeline del incidente.")}>Añadir seguimiento</button></span>)}
      </article>

      <article className="panel suite-card"><h3><Bot/> Decisiones, lenguaje y políticas</h3><p>El parser usa intenciones cerradas, nunca SQL dinámico. Las recomendaciones requieren revisión humana.</p>
        <label>Consulta natural<input value={query} onChange={(event) => setQuery(event.target.value)}/></label><button disabled={busy==="query" || query.length<5} onClick={() => void request("query","natural_query",{query},"Consulta interpretada y auditada.")}>Consultar cartera</button>
        <label>Política<select value={policyType} onChange={(event) => setPolicyType(event.target.value)}>{["contact","credit","charges","routing","security","retention"].map((type) => <option key={type}>{type}</option>)}</select></label>
        <button className="secondary-button" disabled={busy==="policy"} onClick={() => void configure("policy","policy",{policyKey:`${policyType}-${today}`,policyType,visualDefinition:{nodes:[{type:"condition",field:"risk"},{type:"action",value:"human_review"}],edges:[[0,1]]},compiledDefinition:{if:{field:"risk",operator:"gte",value:"high"},then:{action:"human_review"}}},"Versión de política creada; debe simularse y aprobarse.")}>Crear versión visual</button>
        {data?.policies.filter((item)=>item.status==="draft").slice(0,1).map((item)=><button className="secondary-button" key={item.id} disabled={!requestStrategicOperation||busy===`submit-${item.id}`} onClick={() => requestStrategicOperation&&void run(`submit-${item.id}`,async()=>{const simulationId=await requestStrategicOperation("policy_simulation",{policyType:item.type,policyKey:item.key,configuration:{candidateVersion:item.version},from:`${today.slice(0,4)}-01-01`,to:today},commandKey("policy-simulation"));await requestNextEvolution("policy_submission",{policyId:item.id,simulationId},commandKey("policy-submit"));},"Política enviada a simulación y aprobación.")}>Simular y enviar {item.key}</button>)}
        {data?.policies.filter((item)=>item.status==="approved").slice(0,1).map((item)=><button className="secondary-button" key={item.id} onClick={()=>void request(`publish-${item.id}`,"policy_publish",{policyId:item.id,policyKey:item.key},"Política aprobada publicada; la versión anterior fue retirada.")}>Publicar {item.key}</button>)}
        {data?.recommendations.slice(0,2).map((item) => <span className="next-record" key={item.id}><b>{String(item.recommendation.action ?? item.type)}</b><small>{Math.round(item.confidence*100)}% · revisión humana · {item.evidence.length} evidencias</small><button onClick={()=>void request(`recommend-${item.id}`,"recommendation_decision",{recommendationId:item.id,decision:"accept"},"Recomendación aceptada por una persona.")}>Aceptar recomendación</button></span>)}
      </article>

      <article className="panel suite-card"><h3><BadgeDollarSign/> Forecast y rentabilidad</h3><p>Escenarios con bandas explícitas, causalidad desactivada y costes aportados mediante evidencia externa.</p>
        <button disabled={busy==="forecast"} onClick={() => void request("forecast","forecast",{name:`Liquidez ${today}`,baseCurrency:currency,from:today,to:futureDate(90),assumptions:{method:"bounded-scenario",collectionRates:[0.35,0.55,0.75],causal:false}},"Forecast encolado para cálculo autoritativo.")}>Proyectar liquidez 90 días</button>
        {data?.forecasts.slice(0,2).map((item) => <span className="next-record" key={item.id}><b>{item.name}</b><small>{item.status} · {item.expected==null?"sin evidencia":formatMoney(item.expected,item.currency)} esperado</small></span>)}
        {data?.profitability.slice(0,2).map((item) => <span className="next-record" key={item.id}><b>{item.dimensionType} · {item.dimensionKey}</b><small>{formatMoney(item.contribution,item.currency)} contribución · {formatMoney(item.cost,item.currency)} coste</small></span>)}
      </article>

      <article className="panel suite-card"><h3><Boxes/> Campo, datos y marketplace</h3><button disabled={busy==="field"} onClick={() => void run("field",async()=>{const digest=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))).map((byte)=>byte.toString(16).padStart(2,"0")).join(""); await requestNextEvolution("field_sync",{deviceReferenceHash:await digest("managed-field-device"),operationCount:1,payloadReference:"storage://field-sync/pending",payloadSha256:await digest(commandKey("field-payload"))},commandKey("field"));},"Lote móvil cifrado registrado para validación.")}>Registrar sincronización offline</button>
        <button className="secondary-button" disabled={busy==="marketplace"} onClick={() => void configure("marketplace","marketplace",{integrationKey:"erp-certified-sandbox",version:"1.0.0",publisherReference:"publisher://verified",manifestReference:"registry://erp/1.0.0",manifestSha256:"a".repeat(64),permissions:["reports:read"],certificationProfile:{sandboxPassed:false,securityReview:true,leastPrivilege:true}},"Integración enviada a certificación; todavía no está instalada.")}>Solicitar integración marketplace</button>
        <button className="secondary-button" disabled={busy==="country"} onClick={() => void configure("country","country_profile",{countryCode:region.countryCode,legalEvidenceReference:`legal://${region.countryCode.toLowerCase()}/pending-review`,configuration:{currency:region.currency,timezone:region.timezone,retentionDays:region.retentionDays,providers:{tax:region.taxProvider}}},"Perfil país enviado a revisión legal separada.")}>Versionar configuración país</button>
        {data?.countries.filter((item)=>item.status==="approved").slice(0,1).map((item)=><button className="secondary-button" key={item.id} onClick={()=>void request(`country-${item.id}`,"country_activate",{profileId:item.id,countryCode:item.countryCode},"Perfil país aprobado activado; la versión previa fue retirada.")}>Activar perfil {item.countryCode}</button>)}
        {data?.quality.slice(0,3).map((item) => <span className="next-record" key={item.id}><b>{item.type} · {item.entityType}</b><small>{item.field ?? "registro"} · {item.severity}</small></span>)}
      </article>

      <article className="panel suite-card"><h3><Accessibility/> Modelos y accesibilidad continua</h3><label>Revisión del modelo<select value={modelReview} onChange={(event) => setModelReview(event.target.value)}>{["release","drift","fairness","rollback","retirement"].map((type)=><option key={type}>{type}</option>)}</select></label>
        <button disabled={busy==="model"} onClick={() => void request("model","model_review",{modelKey:"collection-priority",modelVersion:"candidate",reviewType:modelReview,metrics:{sampleSize:0},thresholds:{minimumSample:500},findings:["Requiere evidencia del registro de modelos antes de aprobación."]},"Revisión de modelo enviada a gobierno.")}>Solicitar revisión de modelo</button>
        <button className="secondary-button" disabled={busy==="accessibility"} onClick={() => void request("accessibility","accessibility_audit",{route:"/",standard:"wcag_2_2_aaa",assistiveTechnology:"screen-reader-real-device",environment:"staging",releaseId:"manual-candidate"},"Auditoría encolada; no aprobará sin evidencia de tecnología asistiva.")}>Auditar WCAG AAA</button>
        {data?.accessibilityAudits.slice(0,2).map((item)=><span className="next-record" key={item.id}><b>{item.route} · {item.standard}</b><small>{item.technology} · {item.status}</small></span>)}
      </article>
    </div>
  </section>;
}
