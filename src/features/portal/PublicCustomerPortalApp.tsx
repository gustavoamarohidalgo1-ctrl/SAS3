import { useEffect, useState, type CSSProperties } from "react";
import { CalendarClock, FileText, MessageSquareHeart, ShieldCheck } from "lucide-react";
import type { CurrencyCode } from "../../domain/models";
import { addAmounts } from "../../domain/money";
import { buildEnvironment } from "../../config/env";
import { formatMoney } from "../../shared/lib/formatters";
import { useWorkspaceBrand } from "../../shared/hooks/useWorkspaceBrand";

interface PortalStatement {
  client: { name: string; contactName?: string };
  currency: CurrencyCode;
  expiresAt: string;
  paymentsEnabled: boolean;
  invoices: Array<{
    id: string;
    number: string;
    issuedAt: string;
    dueAt: string;
    outstandingAmount: number;
    currency: CurrencyCode;
  }>;
}

const sessionKey = "cobraclaro:portal-session";

function portalEndpoint(path: "exchange" | "statement" | "pay" | "plan" | "evidence" | "feedback") {
  const base = buildEnvironment.supabaseUrl;
  if (!base) throw new Error("El portal público no está configurado.");
  return `${base}/functions/v1/customer-portal/${path}`;
}

async function exchangeLink(token: string) {
  const response = await fetch(portalEndpoint("exchange"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
  const body = await response.json() as {
    sessionToken?: string;
    error?: string;
  };
  if (!response.ok || !body.sessionToken) {
    throw new Error(body.error ?? "El enlace no pudo validarse.");
  }
  sessionStorage.setItem(sessionKey, body.sessionToken);
  return body.sessionToken;
}

async function loadStatement(session: string) {
  const response = await fetch(portalEndpoint("statement"), {
    headers: { Authorization: `Portal ${session}` },
  });
  const body = await response.json() as PortalStatement & { error?: string };
  if (!response.ok) throw new Error(body.error ?? "La sesión expiró.");
  return body;
}

export function PublicCustomerPortalApp() {
  const brand = useWorkspaceBrand();
  const [statement, setStatement] = useState<PortalStatement>();
  const [error, setError] = useState("");
  const [payingInvoiceId, setPayingInvoiceId] = useState("");
  const [checkoutUrl, setCheckoutUrl] = useState("");
  const [selectedInvoices, setSelectedInvoices] = useState<string[]>([]);
  const [installmentCount, setInstallmentCount] = useState(3);
  const [firstDueOn, setFirstDueOn] = useState(
    () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
  );
  const [planNote, setPlanNote] = useState("");
  const [planStatus, setPlanStatus] = useState("");
  const [requestingPlan, setRequestingPlan] = useState(false);
  const [feedbackScore, setFeedbackScore] = useState(0);
  const [feedbackReason, setFeedbackReason] = useState("");
  const [feedbackStatus, setFeedbackStatus] = useState("");
  useEffect(() => {
    let active = true;
    const fragment = new URLSearchParams(location.hash.replace(/^#/, ""));
    const token = fragment.get("token");
    if (token) history.replaceState(null, "", location.pathname);
    const run = async () => {
      try {
        const session =
          (token ? await exchangeLink(token) : null) ??
          sessionStorage.getItem(sessionKey);
        if (!session) throw new Error("El enlace es obligatorio.");
        const loaded = await loadStatement(session);
        if (active) setStatement(loaded);
      } catch (cause) {
        sessionStorage.removeItem(sessionKey);
        if (active) {
          setError(
            cause instanceof Error ? cause.message : "No se abrió el portal.",
          );
        }
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <main className="public-portal-page">
        <section className="portal-public-state" role="alert">
          <ShieldCheck size={34} />
          <h1>Enlace no disponible</h1>
          <p>{error}</p>
          <small>Solicita un enlace nuevo a la empresa que emitió tu factura.</small>
        </section>
      </main>
    );
  }
  if (!statement) {
    return (
      <main className="public-portal-page">
        <section className="portal-public-state" role="status">
          <ShieldCheck size={34} />
          <h1>Validando acceso seguro…</h1>
        </section>
      </main>
    );
  }
  const total = addAmounts(
    statement.invoices.map((invoice) => invoice.outstandingAmount),
    statement.currency,
  );
  const beginPayment = async (invoiceId: string) => {
    const session = sessionStorage.getItem(sessionKey);
    if (!session) return setError("La sesión expiró.");
    setPayingInvoiceId(invoiceId); setCheckoutUrl("");
    try {
      const response = await fetch(portalEndpoint("pay"), {
        method: "POST",
        headers: { Authorization: `Portal ${session}`, "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId, commandId: crypto.randomUUID(), returnUrl: location.href }),
      });
      const body = await response.json() as { checkoutUrl?: string; error?: string };
      if (!response.ok || !body.checkoutUrl) throw new Error(body.error ?? "No se inició el pago.");
      setCheckoutUrl(body.checkoutUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se inició el pago.");
    } finally { setPayingInvoiceId(""); }
  };
  const requestPlan = async () => {
    const session = sessionStorage.getItem(sessionKey);
    if (!session) return setError("La sesión expiró.");
    if (!selectedInvoices.length) return setPlanStatus("Selecciona al menos una factura.");
    setRequestingPlan(true); setPlanStatus("");
    try {
      const response = await fetch(portalEndpoint("plan"), {
        method: "POST",
        headers: { Authorization: `Portal ${session}`, "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceIds: selectedInvoices, installmentCount, firstDueOn,
          note: planNote, commandId: crypto.randomUUID() }),
      });
      const body = await response.json() as { requestId?: string; error?: string };
      if (!response.ok || !body.requestId) throw new Error(body.error ?? "No se solicitó el plan.");
      setPlanStatus("Solicitud recibida. La empresa revisará el plan antes de activarlo.");
      setSelectedInvoices([]); setPlanNote("");
    } catch (cause) {
      setPlanStatus(cause instanceof Error ? cause.message : "No se solicitó el plan.");
    } finally { setRequestingPlan(false); }
  };
  const submitFeedback = async () => {
    const session = sessionStorage.getItem(sessionKey);
    if (!session || !feedbackScore) return;
    setFeedbackStatus("Enviando…");
    try {
      const response = await fetch(portalEndpoint("feedback"), { method:"POST",
        headers:{ Authorization:`Portal ${session}`,"Content-Type":"application/json" },
        body:JSON.stringify({ interactionReference:`statement-${crypto.randomUUID()}`,score:feedbackScore,
          frictionReasons:feedbackReason ? [feedbackReason] : [],comment:null }) });
      const body=await response.json() as { feedbackId?:string; error?:string };
      if (!response.ok || !body.feedbackId) throw new Error(body.error ?? "No se registró la opinión.");
      setFeedbackStatus("Gracias. Tu opinión quedó registrada de forma segura.");
    } catch (cause) { setFeedbackStatus(cause instanceof Error ? cause.message : "No se registró la opinión."); }
  };
  return (
    <main className="public-portal-page" data-visual-preset={brand.visualPreset}
      style={{ "--workspace-accent": brand.accent } as CSSProperties}>
      <section className="public-portal-card">
        <header>
          <span className="brand portal-brand">
            {brand.logoDataUrl && <img src={brand.logoDataUrl} alt="" />}
            {brand.productName}
          </span>
          <span><ShieldCheck size={16} /> Sesión segura</span>
        </header>
        <ol className="portal-checkout-steps" aria-label="Progreso del pago">
          <li className="active"><span>1</span> Revisar</li>
          <li><span>2</span> Elegir</li>
          <li><span>3</span> Confirmar</li>
        </ol>
        <div className="portal-welcome">
          <span>Estado de cuenta de</span>
          <h1>{statement.client.name}</h1>
          <p>
            Saldo pendiente: {formatMoney(total, statement.currency)}
          </p>
        </div>
        <div className="portal-invoices">
          {statement.invoices.map((invoice) => (
            <article key={invoice.id}>
              <label className="portal-invoice-selector">
                <input type="checkbox" aria-label={`Incluir factura ${invoice.number} en el plan`}
                  checked={selectedInvoices.includes(invoice.id)} onChange={(event) =>
                    setSelectedInvoices(event.target.checked
                      ? [...selectedInvoices, invoice.id]
                      : selectedInvoices.filter((id) => id !== invoice.id))} />
              </label>
              <div>
                <FileText size={18} />
                <span>
                  <strong>{invoice.number}</strong>
                  <small>Vence {invoice.dueAt}</small>
                </span>
              </div>
              <strong>
                {formatMoney(invoice.outstandingAmount, invoice.currency)}
              </strong>
              {statement.paymentsEnabled && <button disabled={Boolean(payingInvoiceId)}
                onClick={() => void beginPayment(invoice.id)}>
                {payingInvoiceId === invoice.id ? "Preparando…" : "Pagar factura"}
              </button>}
            </article>
          ))}
        </div>
        {!!statement.invoices.length && <section className="portal-payment-plan">
          <h2><CalendarClock size={20} /> Solicitar plan de pago</h2>
          <p>Selecciona las facturas y propone un calendario. La solicitud requiere aprobación.</p>
          <div>
            <label>Cuotas<select value={installmentCount}
              onChange={(event) => setInstallmentCount(Number(event.target.value))}>
              {[2, 3, 4, 6, 9, 12].map((count) => <option value={count} key={count}>{count}</option>)}
            </select></label>
            <label>Primera cuota<input type="date" min={new Date().toISOString().slice(0, 10)}
              value={firstDueOn} onChange={(event) => setFirstDueOn(event.target.value)} /></label>
          </div>
          <label>Comentario opcional<textarea maxLength={1000} value={planNote}
            onChange={(event) => setPlanNote(event.target.value)} /></label>
          <button disabled={requestingPlan || !selectedInvoices.length}
            onClick={() => void requestPlan()}>
            {requestingPlan ? "Enviando…" : `Solicitar ${installmentCount} cuotas`}
          </button>
          {planStatus && <p className="form-status" role="status">{planStatus}</p>}
        </section>}
        {!statement.invoices.length && (
          <p className="form-status">No tienes documentos pendientes.</p>
        )}
        {checkoutUrl
          ? <a className="portal-pay" href={checkoutUrl}>Continuar al pago seguro</a>
          : <button className="portal-pay" disabled>
            {statement.paymentsEnabled
              ? `Selecciona una factura · total ${formatMoney(total, statement.currency)}`
              : "Pago en línea aún no habilitado"}
          </button>}
        <section className="portal-feedback">
          <h2><MessageSquareHeart size={20} /> ¿Qué tan claro fue el proceso?</h2>
          <div>{[1,2,3,4,5].map((score) => <button key={score} aria-label={`${score} de 5`}
            className={feedbackScore===score ? "active" : undefined} onClick={() => setFeedbackScore(score)}>{score}</button>)}</div>
          <label>¿Qué podríamos mejorar?<select value={feedbackReason} onChange={(event) => setFeedbackReason(event.target.value)}>
            <option value="">Sin observación</option><option value="payment_clarity">Claridad del pago</option>
            <option value="plan_options">Opciones del plan</option><option value="document_access">Acceso a documentos</option>
            <option value="accessibility">Accesibilidad</option></select></label>
          <button disabled={!feedbackScore || feedbackStatus==="Enviando…"} onClick={() => void submitFeedback()}>Enviar opinión</button>
          {feedbackStatus && <p className="form-status" role="status">{feedbackStatus}</p>}
        </section>
        <small>
          La sesión expira el{" "}
          {new Intl.DateTimeFormat("es-PE", {
            dateStyle: "medium",
            timeStyle: "short",
          }).format(new Date(statement.expiresAt))}. {brand.legalFooter}
        </small>
      </section>
    </main>
  );
}
