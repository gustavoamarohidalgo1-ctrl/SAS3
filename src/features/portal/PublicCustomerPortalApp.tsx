import { useEffect, useState } from "react";
import { FileText, ShieldCheck } from "lucide-react";
import type { CurrencyCode } from "../../domain/models";
import { addAmounts } from "../../domain/money";
import { buildEnvironment } from "../../config/env";
import { formatMoney } from "../../shared/lib/formatters";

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

function portalEndpoint(path: "exchange" | "statement") {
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
  const [statement, setStatement] = useState<PortalStatement>();
  const [error, setError] = useState("");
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
  return (
    <main className="public-portal-page">
      <section className="public-portal-card">
        <header>
          <span className="brand">CobraClaro</span>
          <span><ShieldCheck size={16} /> Sesión segura</span>
        </header>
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
            </article>
          ))}
        </div>
        {!statement.invoices.length && (
          <p className="form-status">No tienes documentos pendientes.</p>
        )}
        <button className="portal-pay" disabled={!statement.paymentsEnabled}>
          {statement.paymentsEnabled
            ? `Pagar ${formatMoney(total, statement.currency)}`
            : "Pago en línea aún no habilitado"}
        </button>
        <small>
          La sesión expira el{" "}
          {new Intl.DateTimeFormat("es-PE", {
            dateStyle: "medium",
            timeStyle: "short",
          }).format(new Date(statement.expiresAt))}.
        </small>
      </section>
    </main>
  );
}
