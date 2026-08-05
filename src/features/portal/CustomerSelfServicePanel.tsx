import { useState } from "react";
import { CalendarCheck2, CircleHelp, FileDown, Split, Star } from "lucide-react";
import type { Client, Invoice } from "../../domain/models";
import { useCobraClaroOperations, useCobraClaroPortfolio } from "../../application/providers/CobraClaroSlices";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { formatMoney } from "../../shared/lib/formatters";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";

interface ProposedPaymentPlan {
  id: string;
  clientId: string;
  invoiceId: string;
  installments: number;
  amount: number;
  firstDueAt: string;
  status: "pending_review" | "approved" | "rejected";
  createdAt: string;
}

export function CustomerSelfServicePanel({ client, invoices }: { client: Client; invoices: Invoice[] }) {
  const ratingKey = scopedStorageKey(`cobraclaro:portal-rating:${client.id}`, usePersistenceScope());
  const { registerPromise } = useCobraClaroPortfolio();
  const { createInvoiceDispute } = useCobraClaroOperations();
  const [invoiceId, setInvoiceId] = useState(invoices[0]?.id ?? "");
  const [message, setMessage] = useState("");
  const [installments, setInstallments] = useState<2 | 3 | 4 | 6>(3);
  const [plans, setPlans] = usePersistentList<ProposedPaymentPlan>("cobraclaro:payment-plans", []);
  const [planBusy, setPlanBusy] = useState(false);
  const invoice = invoices.find((item) => item.id === invoiceId);
  return <section className="customer-self-service"><h3>Autoservicio</h3>
    <label>Documento<select value={invoiceId} onChange={(event) => setInvoiceId(event.target.value)}>
      {invoices.map((item) => <option value={item.id} key={item.id}>Documento {item.number}</option>)}</select></label>
    <div><button disabled={!invoice} onClick={() => window.print()}><FileDown /> Estado de cuenta</button>
      <button disabled={!invoice} onClick={() => {
        if (!invoice) return; setMessage("Registrando propuesta…");
        const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 7);
        void registerPromise(invoice.id, tomorrow.toISOString().slice(0, 10),
          invoice.outstandingAmount ?? invoice.amount, `Propuesta desde portal de ${client.name}`)
          .then(() => setMessage("Propuesta de pago registrada."), () => setMessage("No se pudo registrar la propuesta."));
      }}><CalendarCheck2 /> Proponer fecha</button>
      <button disabled={!invoice} onClick={() => {
        if (!invoice) return; setMessage("Registrando observación…");
        void createInvoiceDispute(invoice.id, "Observación registrada desde el portal", { category: "other" })
          .then(() => setMessage("Observación registrada para revisión."), () => setMessage("No se pudo registrar la observación."));
      }}><CircleHelp /> Reportar problema</button></div>
    {invoice && <div className="payment-plan-builder">
      <div><span><Split /> PLAN DE PAGO</span><strong>Propón cuotas para revisión</strong></div>
      <label>Número de cuotas<select value={installments}
        onChange={(event) => setInstallments(Number(event.target.value) as 2 | 3 | 4 | 6)}>
        {[2, 3, 4, 6].map((value) => <option key={value} value={value}>{value} cuotas</option>)}
      </select></label>
      <div className="installment-preview">
        {Array.from({ length: installments }, (_, index) => {
          const due = new Date(); due.setDate(due.getDate() + 7 + index * 30);
          return <span key={index}><b>{index + 1}</b><small>{due.toLocaleDateString("es-PE", { day: "2-digit", month: "short" })}</small>
            <strong>{formatMoney((invoice.outstandingAmount ?? invoice.amount) / installments, invoice.currency)}</strong></span>;
        })}
      </div>
      <button disabled={planBusy} onClick={() => {
        const firstDue = new Date(); firstDue.setDate(firstDue.getDate() + 7);
        const amount = (invoice.outstandingAmount ?? invoice.amount) / installments;
        setPlanBusy(true);
        void registerPromise(invoice.id, firstDue.toISOString().slice(0, 10), amount,
          `Primera cuota de propuesta en ${installments} pagos`)
          .then(() => {
            setPlans([...plans, { id: crypto.randomUUID(), clientId: client.id,
              invoiceId: invoice.id, installments, amount, firstDueAt: firstDue.toISOString().slice(0, 10),
              status: "pending_review", createdAt: new Date().toISOString() }]);
            setMessage("Plan enviado para revisión del equipo financiero.");
          }, () => setMessage("No se pudo registrar el plan propuesto."))
          .finally(() => setPlanBusy(false));
      }}>{planBusy ? "Enviando…" : "Enviar propuesta de cuotas"}</button>
      {plans.filter((plan) => plan.clientId === client.id).slice(-1).map((plan) =>
        <small className="plan-status" key={plan.id}>Última propuesta: {plan.installments} cuotas · pendiente de revisión</small>)}
    </div>}
    <div className="portal-rating"><Star /> ¿Fue fácil resolverlo? {[1, 2, 3, 4, 5].map((value) => <button key={value}
      onClick={() => { try { window.localStorage?.setItem(ratingKey, String(value)); } catch { /* opcional */ } }}>{value}</button>)}</div>
    {message && <p role="status">{message}</p>}
  </section>;
}
