import { useEffect, useRef, useState } from "react";
import { FileText, ShoppingCart, ShieldAlert, UserRound, X } from "lucide-react";
import type { CobraClaroStore } from "../../../application/providers/CobraClaroContext";
import { useAccessibleDialog } from "../../../shared/hooks/useAccessibleDialog";
import { formatMoney } from "../../../shared/lib/formatters";
import { outstanding } from "../../../domain/portfolio";
import type { CurrencyCode } from "../../../domain/models";
import {
  workspacePeekEvent,
  type PeekRequest,
} from "../workspacePeek";

interface PeekModel {
  title: string;
  clientName: string;
  clientDetail: string;
  amount?: number;
  currency: CurrencyCode;
  details: Array<[string, string]>;
  note?: string;
}

const icons = { client: UserRound, invoice: FileText, order: ShoppingCart, dispute: ShieldAlert };

const clientDetail = (client?: CobraClaroStore["clients"][number]) => ({
  clientName: client?.name ?? "Entidad operativa",
  clientDetail: client ? `RUC ${client.ruc} · ${client.contact}` : "Información relacionada",
});

function resolveClient(store: CobraClaroStore, id: string): PeekModel {
  const client = store.clients.find((item) => item.id === id);
  return { title: client?.name ?? "Cliente", ...clientDetail(client), currency: store.currency,
    details: [["Responsable", client?.salesperson ?? "Sin asignar"],
      ["Riesgo", client?.risk ?? "Sin clasificar"]] };
}

function resolveInvoice(store: CobraClaroStore, id: string): PeekModel {
  const invoice = store.invoices.find((item) => item.id === id);
  const client = store.clients.find((item) => item.id === invoice?.clientId);
  return { title: invoice?.number ?? "Factura", ...clientDetail(client),
    amount: invoice ? outstanding(invoice) : undefined, currency: invoice?.currency ?? store.currency,
    details: [["Vencimiento", invoice?.dueAt ?? "—"], ["Estado", invoice?.status ?? "—"]] };
}

function resolveOrder(store: CobraClaroStore, id: string): PeekModel {
  const order = store.salesOrders.find((item) => item.id === id);
  const client = store.clients.find((item) => item.id === order?.clientId);
  return { title: order?.number ?? "Pedido", ...clientDetail(client), amount: order?.amount,
    currency: order?.currency ?? store.currency, details: [["Creado", order?.createdAt.slice(0, 10) ?? "—"],
      ["Estado", order?.status ?? "—"]] };
}

function resolveDispute(store: CobraClaroStore, id: string): PeekModel {
  const dispute = store.invoiceDisputes.find((item) => item.id === id);
  const invoice = store.invoices.find((item) => item.id === dispute?.invoiceId);
  const client = store.clients.find((item) => item.id === invoice?.clientId);
  return { title: "Disputa", ...clientDetail(client), currency: store.currency,
    details: [["Categoría", dispute?.category ?? "otro"],
      ["Estado", dispute?.status ?? "—"]], note: dispute?.reason };
}

const resolvers = { client: resolveClient, invoice: resolveInvoice,
  order: resolveOrder, dispute: resolveDispute };

function resolvePeekModel(store: CobraClaroStore, request: PeekRequest): PeekModel {
  return resolvers[request.kind](store, request.id);
}

export function WorkspacePeekPanel({ store }: { store: CobraClaroStore }) {
  const [request, setRequest] = useState<PeekRequest>();
  const panelRef = useRef<HTMLElement>(null);
  useAccessibleDialog(panelRef, () => setRequest(undefined));
  useEffect(() => {
    const open = (event: Event) => setRequest((event as CustomEvent<PeekRequest>).detail);
    window.addEventListener(workspacePeekEvent, open);
    return () => window.removeEventListener(workspacePeekEvent, open);
  }, []);
  if (!request) return null;
  const Icon = icons[request.kind];
  const model = resolvePeekModel(store, request);
  return <div className="peek-backdrop" role="presentation" onMouseDown={() => setRequest(undefined)}>
    <section ref={panelRef} tabIndex={-1} className="workspace-peek-panel" role="dialog"
      aria-modal="true" aria-labelledby="workspace-peek-title" onMouseDown={(event) => event.stopPropagation()}>
      <header><span className={`peek-icon ${request.kind}`}><Icon /></span><div><small>VISTA RÁPIDA</small>
        <h2 id="workspace-peek-title">{model.title}</h2></div><button aria-label="Cerrar vista rápida"
          onClick={() => setRequest(undefined)}><X /></button></header>
      <div className="peek-identity"><strong>{model.clientName}</strong><span>{model.clientDetail}</span></div>
      {model.amount !== undefined && <div className="peek-amount"><span>Importe relacionado</span>
        <strong>{formatMoney(model.amount, model.currency)}</strong></div>}
      <dl>{model.details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      {model.note && <p className="peek-note">{model.note}</p>}
      <footer><button className="primary-button" onClick={() => setRequest(undefined)}>Continuar trabajando</button></footer>
    </section>
  </div>;
}
