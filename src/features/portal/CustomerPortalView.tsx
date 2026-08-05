import { useState, type CSSProperties } from "react";
import { ArrowUpRight, Download, FileWarning, Link2 } from "lucide-react";
import { useCobraClaroPortfolio, useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import { addAmounts } from "../../domain/money";
import { buildEnvironment } from "../../config/env";
import { outstanding } from "../../domain/portfolio";
import { formatMoney } from "../../shared/lib/formatters";
import { CustomerSelfServicePanel } from "./CustomerSelfServicePanel";
import { PortalExperienceSuite } from "./PortalExperienceSuite";
import { useWorkspaceBrand } from "../../shared/hooks/useWorkspaceBrand";
import { LocalDraftNotice } from "../../shared/components/LocalDraftNotice";
export function CustomerPortalView() {
  const { runtime } = useCobraClaroSession();
  const { clients, invoices, createPortalLink, requestSecureDocument } =
    useCobraClaroPortfolio();
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [linkStatus, setLinkStatus] = useState("");
  const brand = useWorkspaceBrand();
  const client = clients.find((item) => item.id === clientId);
  if (!client) {
    return (
      <section className="panel advanced-empty" role="status">
        <FileWarning size={28} />
        <strong>El portal todavía no tiene clientes</strong>
        <span>Registra el primer cliente y una factura para habilitar la vista previa.</span>
      </section>
    );
  }
  const open = invoices.filter((invoice) => invoice.clientId === clientId &&
    ["pending", "promised"].includes(invoice.status));
  const total = addAmounts(open.map(outstanding), client.creditCurrency);
  return (<>
    <div className="portal-wrapper">
      <div className="portal-toolbar">
        <span>Vista previa del portal</span>
        <select
          aria-label="Cliente de la vista previa del portal"
          value={clientId}
          onChange={(event) => setClientId(event.target.value)}
        >
          {clients.map((item) => (
            <option value={item.id} key={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <button
          disabled={runtime !== "supabase"}
          onClick={() => {
            setLinkStatus("Generando enlace…");
            void createPortalLink(clientId)
              .then(async (token) => {
                const base =
                  buildEnvironment.publicAppUrl ?? window.location.origin;
                const url = `${base.replace(/\/$/u, "")}/pago#token=${encodeURIComponent(token)}`;
                await navigator.clipboard?.writeText(url);
                setLinkStatus("Enlace seguro copiado; expira en siete días.");
              })
              .catch((cause) =>
                setLinkStatus(
                  cause instanceof Error
                    ? cause.message
                    : "No se pudo generar el enlace.",
                ),
              );
          }}
        >
          <Link2 size={15} /> Copiar enlace
        </button>
        {linkStatus && <span role="status">{linkStatus}</span>}
      </div>
      <section className="customer-portal"
        style={{ "--portal-brand-accent": brand.accent } as CSSProperties}>
        <header>
          <div className="brand portal-brand">
            {brand.logoDataUrl ? <img className="brand-logo" src={brand.logoDataUrl} alt="" /> :
              <div className="brand-mark"><span /><span /><span /></div>}
            <span>{brand.productName}</span>
          </div>
          <span>{brand.portalTitle}</span>
        </header>
        <div className="portal-welcome">
          <span>Hola, {client.contact}</span>
          <h2>{client.name}</h2>
          <p>
            Tienes {open.length} documentos pendientes por{" "}
            {formatMoney(total, client.creditCurrency)}.
          </p>
        </div>
        <div className="portal-invoices">
          {open.map((invoice) => (
            <article key={invoice.id}>
              <div>
                <FileWarning size={18} />
                <span>
                  <strong>{invoice.number}</strong>
                  <small>Vence {invoice.dueAt}</small>
                </span>
              </div>
              <strong>
                {formatMoney(outstanding(invoice), invoice.currency)}
              </strong>
              <button
                disabled={runtime !== "supabase"}
                title="Genera el PDF en almacenamiento privado"
                onClick={() => {
                  setLinkStatus("Solicitando PDF seguro…");
                  void requestSecureDocument(
                    clientId,
                    invoice.id,
                    "invoice",
                  ).then(() =>
                    setLinkStatus(
                      "PDF solicitado; aparecerá cuando el proveedor lo genere.",
                    ),
                  ).catch((cause) =>
                    setLinkStatus(cause instanceof Error
                      ? cause.message : "No se pudo solicitar el PDF."),
                  );
                }}
              >
                <Download size={15} /> PDF
              </button>
            </article>
          ))}
        </div>
        <button
          className="portal-pay"
          disabled title="Disponible al configurar una pasarela de pagos"
        >
          Pagar {formatMoney(total, client.creditCurrency)}{" "}
          <ArrowUpRight size={17} />
        </button>
        <div className="portal-secondary">
          <button disabled>Ya realicé el pago</button>
          <button disabled>Tengo un problema con una factura</button>
        </div>
        <CustomerSelfServicePanel client={client} invoices={open} />
        <footer className="portal-legal-copy">{brand.legalFooter}</footer>
      </section>
    </div>
    {runtime === "supabase" && <LocalDraftNotice>Orquestación de pasarela,
      intentos, encuestas y recibos permanecen como prototipos locales hasta
      conectar comandos y webhooks autoritativos.</LocalDraftNotice>}
    <PortalExperienceSuite />
    </>);
}
