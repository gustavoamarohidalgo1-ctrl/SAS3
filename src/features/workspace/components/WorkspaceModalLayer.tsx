import { Check, X } from "lucide-react";
import type { CobraClaroStore } from "../../../application/providers/CobraClaroContext";
import type { ViewName } from "../../../app/view";
import { formatMoney } from "../../../shared/lib/formatters";
import { ImportModal } from "../../invoicing/modals/ImportModal";
import { NewInvoiceModal } from "../../invoicing/modals/NewInvoiceModal";
import { PaymentModal } from "../../invoicing/modals/PaymentModal";
import { PromiseModal } from "../../invoicing/modals/PromiseModal";

type Execute = (action: () => Promise<void>, onSuccess: () => void) => Promise<void>;

interface Props {
  store: CobraClaroStore;
  showNewInvoice: boolean;
  setShowNewInvoice: (show: boolean) => void;
  showImport: boolean;
  setShowImport: (show: boolean) => void;
  paymentInvoiceId?: string;
  setPaymentInvoiceId: (id?: string) => void;
  promiseInvoiceId?: string;
  setPromiseInvoiceId: (id?: string) => void;
  toast?: string;
  setToast: (toast?: string) => void;
  setView: (view: ViewName) => void;
  execute: Execute;
}

export function WorkspaceModalLayer({
  store, showNewInvoice, setShowNewInvoice, showImport, setShowImport,
  paymentInvoiceId, setPaymentInvoiceId, promiseInvoiceId, setPromiseInvoiceId,
  toast, setToast, setView, execute,
}: Props) {
  const paymentInvoice = store.invoices.find((item) => item.id === paymentInvoiceId);
  const promiseInvoice = store.invoices.find((item) => item.id === promiseInvoiceId);
  return <>
    {showNewInvoice && <NewInvoiceModal clients={store.clients}
      currency={store.currency} loadClientPage={store.loadClientPage}
      onClose={() => setShowNewInvoice(false)} onCreate={(invoice) => execute(
        () => store.createInvoice(invoice),
        () => {
          setShowNewInvoice(false);
          setView("portfolio");
          setToast("Factura guardada correctamente.");
        },
      )} />}
    {showImport && <ImportModal onClose={() => setShowImport(false)}
      onImport={async (csv) => {
        try {
          const result = await store.importCsv(csv);
          if (result.imported) setToast(`${result.imported} facturas importadas.`);
          return result;
        } catch (cause) {
          const message = cause instanceof Error
            ? cause.message : "No se pudo importar la cartera.";
          setToast(message);
          return { imported: 0, skipped: 0, errors: [message] };
        }
      }} />}
    {paymentInvoice && <PaymentModal invoice={paymentInvoice}
      client={store.clients.find((item) => item.id === paymentInvoice.clientId)!}
      onClose={() => setPaymentInvoiceId(undefined)}
      onSubmit={(amount, method, reference) => execute(
        () => store.registerPayment(paymentInvoice.id, amount, method, reference),
        () => {
          setPaymentInvoiceId(undefined);
          setToast(`Pago de ${formatMoney(amount, paymentInvoice.currency)} registrado.`);
        },
      )} />}
    {promiseInvoice && <PromiseModal invoice={promiseInvoice}
      client={store.clients.find((item) => item.id === promiseInvoice.clientId)!}
      onClose={() => setPromiseInvoiceId(undefined)} today={store.today}
      onSubmit={(date, amount, note) => execute(
        () => store.registerPromise(promiseInvoice.id, date, amount, note),
        () => {
          setPromiseInvoiceId(undefined);
          setToast("Promesa de pago registrada.");
        },
      )} />}
    {toast && <button className="toast" aria-live="polite" role="status"
      onClick={() => setToast(undefined)}>
      <Check size={17} />{toast}<X size={15} />
    </button>}
  </>;
}
