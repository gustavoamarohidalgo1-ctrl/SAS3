import { useCallback, useEffect, useState } from "react";
import { Boxes, DatabaseZap, FileLock2, Fingerprint, Gauge, RefreshCw, ShieldCheck, Webhook } from "lucide-react";
import { useCobraClaroOperations, useCobraClaroPortfolio, useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import type { EnterpriseEvolutionConsole } from "../../domain/contracts/OperationalPlatform";
import { formatMoney } from "../../shared/lib/formatters";

const commandKey = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

export function EnterpriseEvolutionCenter() {
  const { runtime, currency } = useCobraClaroSession();
  const { invoices } = useCobraClaroPortfolio();
  const actions = useCobraClaroOperations();
  const { loadEnterpriseEvolutionConsole, configureEnterpriseCapability,
    requestEnterpriseOperation, transitionBulkOperation, decideEnterpriseRequest } = actions;
  const [data, setData] = useState<EnterpriseEvolutionConsole>();
  const [busy, setBusy] = useState(""); const [message, setMessage] = useState("");
  const [providerReference, setProviderReference] = useState("identity://corporate-oidc");
  const [webhookReference, setWebhookReference] = useState("endpoint://erp-events");

  const load = useCallback(async () => {
    if (!loadEnterpriseEvolutionConsole) return;
    setBusy("load");
    try { setData(await loadEnterpriseEvolutionConsole()); setMessage(""); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : "No se pudo cargar el gobierno empresarial."); }
    finally { setBusy(""); }
  }, [loadEnterpriseEvolutionConsole]);

  useEffect(() => {
    if (runtime !== "supabase") return undefined;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, runtime]);

  async function run(id: string, action: () => Promise<unknown>, success: string) {
    setBusy(id); setMessage("");
    try { await action(); setMessage(success); await load(); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : "La operación no se completó."); }
    finally { setBusy(""); }
  }
  if (runtime !== "supabase" || !loadEnterpriseEvolutionConsole || !configureEnterpriseCapability ||
    !requestEnterpriseOperation || !transitionBulkOperation || !decideEnterpriseRequest) return null;
  const firstInvoice = invoices[0];
  const configure = (id: string, capability: string, config: Record<string, unknown>, success: string) =>
    run(id, () => configureEnterpriseCapability(capability, config), success);
  const request = (id: string, operation: string, payload: Record<string, unknown>, success: string) =>
    run(id, () => requestEnterpriseOperation(operation, payload, commandKey(id)), success);

  return <section className="advanced-suite enterprise-evolution-center">
    <header className="suite-heading"><div><span className="eyebrow">EVOLUCIÓN EMPRESARIAL</span>
      <h2>Experiencia, finanzas y plataforma bajo autoridad remota</h2>
      <p>Los cambios sensibles requieren AAL2, referencias administradas y aprobación separada.</p></div>
      <button className="secondary-button" disabled={busy === "load"} onClick={() => void load()}><RefreshCw size={17} /> Actualizar</button></header>
    {message && <p className="form-status" role="status">{message}</p>}
    {data && <div className="enterprise-summary">
      <span><strong>{data.bulkOperations.length}</strong> operaciones masivas</span>
      <span><strong>{data.unidentifiedPayments.length}</strong> pagos por identificar</span>
      <span><strong>{data.identityConnections.length}</strong> identidades empresariales</span>
      <span><strong>{data.journeys.filter((item) => item.status === "passed").length}</strong> recorridos aprobados</span>
    </div>}
    <div className="suite-grid enterprise-evolution-grid">
      <article className="panel suite-card"><h3><Gauge /> Experiencia por rol</h3>
        <p>Define una superficie compacta para gestores sin alterar permisos del servidor.</p>
        <button disabled={busy === "role"} onClick={() => void configure("role","role_workspace",{
          role:"collector",capabilities:["portfolio","clients","operations","messages"],defaultCapability:"portfolio",
          layout:{ density:"compact", priorityPanel:true } },"Workspace de cobranza guardado.")}>Configurar rol cobrador</button>
        <button className="secondary-button" disabled={busy === "guardrails"} onClick={() => void configure("guardrails","contact_guardrails",{
          maxContacts:4,cooldownHours:48,quietStart:"20:00",quietEnd:"08:00",respectDisputes:true,
          respectVulnerability:true,learnPreferredChannel:true },"Fatiga, disputas y vulnerabilidad protegidas.")}>Aplicar guardas de contacto</button>
        {data?.contactGuardrails && <small>Máximo {data.contactGuardrails.maxContacts} contactos/7 días · pausa {data.contactGuardrails.cooldownHours} h.</small>}
      </article>

      <article className="panel suite-card"><h3><Boxes /> Acciones masivas seguras</h3>
        <p>Calcula una vista previa autoritativa, genera digest y solicita aprobación antes de ejecutar.</p>
        <button disabled={busy === "bulk"} onClick={() => void run("bulk",async () => {
          const id=await requestEnterpriseOperation("bulk",{ operationType:"schedule_contact",targetType:"invoice",
            filter:{ status:"pending",overdueOnly:true } },commandKey("bulk")); await transitionBulkOperation(id,"submit");
        },"Vista previa enviada a aprobación; aún no se modificó la cartera.")}>Previsualizar y enviar</button>
        {data?.bulkOperations.slice(0,3).map((item) => <span key={item.id}><b>{item.previewCount} objetivos</b>
          <small>{formatMoney(item.previewAmount,currency)} · {item.status}</small></span>)}
      </article>

      <article className="panel suite-card"><h3><DatabaseZap /> Excepciones financieras</h3>
        <button disabled={busy === "unidentified"} onClick={() => void request("unidentified","unidentified_payment",{
          externalReference:`MANUAL-${new Date().toISOString()}`,amount:100,currency,receivedAt:new Date().toISOString(),source:"manual_review"
        },"Pago no identificado ingresado a investigación.")}>Registrar pago no identificado</button>
        <button className="secondary-button" disabled={!firstInvoice || busy === "adjustment"} onClick={() => firstInvoice && void request("adjustment","financial_adjustment",{
          adjustmentType:"credit_note",entityType:"invoice",entityId:firstInvoice.id,amount:10,currency:firstInvoice.currency,
          reason:"Solicitud de nota de crédito sujeta a validación tributaria y aprobación separada."
        },"Ajuste financiero enviado a revisión; no fue aplicado automáticamente.")}>Solicitar nota de crédito</button>
        {data?.unidentifiedPayments.slice(0,3).map((item) => <span key={item.id}><b>{item.reference}</b><small>{formatMoney(item.amount,item.currency)} · {item.status}</small></span>)}
        {data?.adjustments.filter((item) => item.status === "pending").slice(0,2).map((item) => <span key={item.id}><b>{item.type}</b>
          <small>{formatMoney(item.amount,item.currency)} · pendiente</small><button onClick={() => void run(`approve-${item.id}`,
            () => decideEnterpriseRequest("financial_adjustment",item.id,"approve"),"Ajuste aprobado para ejecución separada.")}>Aprobar ajuste</button></span>)}
      </article>

      <article className="panel suite-card"><h3><Fingerprint /> Identidad y acceso</h3>
        <label>Referencia OIDC/SAML<input value={providerReference} onChange={(event) => setProviderReference(event.target.value)} /></label>
        <button disabled={busy === "identity" || providerReference.length < 8} onClick={() => void configure("identity","identity_connection",{
          providerType:"oidc",providerReference,verifiedDomains:[],provisioningMode:"scim"
        },"Conexión OIDC registrada para validación; no se almacenaron secretos.")}>Registrar identidad empresarial</button>
        <button className="secondary-button" disabled={busy === "access"} onClick={() => void configure("access","conditional_access",{
          name:"Operaciones financieras",allowedCountries:["PE"],deniedCountries:[],minimumDeviceTrust:"financial",
          requireAal2:true,riskThreshold:35,status:"monitor"
        },"Política condicional creada inicialmente en modo observación.")}>Crear acceso condicional</button>
      </article>

      <article className="panel suite-card"><h3><FileLock2 /> Datos y exportaciones</h3>
        <button disabled={busy === "classification"} onClick={() => void configure("classification","data_classification",{
          name:"Finanzas restringidas",entityTypes:["invoice","payment","client"],classification:"restricted",
          detectionRules:{ fields:["taxId","email","phone"] },handlingRules:{ watermarkExports:true,requireApproval:true },status:"enforce"
        },"Clasificación de datos aplicada.")}>Clasificar datos sensibles</button>
        <button className="secondary-button" disabled={busy === "export"} onClick={() => void request("export","protected_export",{
          exportType:"portfolio",filters:{ status:"overdue" },classification:"restricted"
        },"Exportación con marca de agua enviada a aprobación.")}>Solicitar exportación protegida</button>
        <button className="secondary-button" disabled={busy === "archive"} onClick={() => void request("archive","cold_storage",{
          dataClass:"audit",from:"2020-01-01",to:"2020-12-31",reason:"Archivado reglamentario con restauración selectiva y manifiesto verificable."
        },"Archivado frío solicitado; requiere aprobación y verificación.")}>Solicitar archivado frío</button>
        {data?.exports.filter((item) => item.status === "pending").slice(0,1).map((item) => <button key={item.id}
          onClick={() => void run(`approve-${item.id}`,() => decideEnterpriseRequest("protected_export",item.id,"approve"),
            "Exportación aprobada; el worker generará el artefacto.")}>Aprobar exportación pendiente</button>)}
        {data?.archives.filter((item) => item.status === "requested").slice(0,1).map((item) => <button key={item.id}
          onClick={() => void run(`approve-${item.id}`,() => decideEnterpriseRequest("cold_storage",item.id,"approve"),
            "Archivado aprobado para ejecución y verificación.")}>Aprobar archivado pendiente</button>)}
      </article>

      <article className="panel suite-card"><h3><Webhook /> Extensiones y eventos</h3>
        <label>Referencia del endpoint<input value={webhookReference} onChange={(event) => setWebhookReference(event.target.value)} /></label>
        <button disabled={busy === "webhook" || webhookReference.length < 8} onClick={() => void configure("webhook","webhook",{
          name:"ERP eventos",credentialReference:"vault://erp-webhook",endpointReference:webhookReference,
          eventTypes:["payment.registered.v1","invoice.overdue.v1"],signingKeyReference:"kms://webhook-signing"
        },"Webhook creado en sandbox con firma referenciada.")}>Configurar webhook</button>
        <button className="secondary-button" disabled={busy === "extension"} onClick={() => void configure("extension","extension",{
          key:"erp-sandbox",version:"1.0.0",manifestReference:"registry://erp-sandbox/1.0.0",
          manifestSha256:"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",permissions:["reports:read"]
        },"Extensión instalada en revisión; todavía no tiene autoridad activa.")}>Instalar extensión sandbox</button>
      </article>

      <article className="panel suite-card"><h3><ShieldCheck /> Métricas y pruebas continuas</h3>
        <button disabled={busy === "metric"} onClick={() => void configure("metric","metric",{
          key:"recovery_cost_ratio",name:"Costo de recuperación",definition:"Costo verificable por canal dividido entre el importe recuperado.",
          formula:"channel_cost / recovered_amount",grain:"week",dimensions:["channel","strategy"]
        },"Métrica incorporada al catálogo con definición y propietario.")}>Registrar métrica certificable</button>
        <button className="secondary-button" disabled={busy === "journey"} onClick={() => void request("journey","synthetic_journey",{
          journeyKey:"reconciliation",environment:"staging",releaseId:"manual-validation"
        },"Recorrido sintético encolado; el worker registrará evidencia real.")}>Probar recorrido crítico</button>
        {data?.intelligence.slice(0,2).map((item) => <span key={`${item.type}-${item.segment}`}><b>{item.type}</b>
          <small>{item.sampleSize} casos · {item.suppressed ? "suprimido por privacidad" : item.explanation}</small></span>)}
      </article>
    </div>
  </section>;
}
