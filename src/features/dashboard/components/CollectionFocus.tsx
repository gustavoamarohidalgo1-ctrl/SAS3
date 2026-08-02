import { Sparkles } from "lucide-react";
import { addAmounts } from "../../../domain/money";
import {
  daysFromDue,
  outstanding,
} from "../../../domain/portfolio";
import { formatMoney } from "../../../shared/lib/formatters";
import type {
  Client,
  CollectionTask,
  CurrencyCode,
  Invoice,
  InvoiceDispute,
  PaymentPromise,
} from "../../../domain/models";
import { CollectionPriorityRow } from "./CollectionPriorityRow";

export function CollectionFocus({
  clients,
  invoices,
  currency,
  today,
  markPaid,
  addPromise,
  openOperations,
  promises,
  collectionTasks,
  invoiceDisputes,
}: {
  clients: Client[];
  invoices: Invoice[];
  currency: CurrencyCode;
  today: string;
  markPaid: (id: string) => void;
  addPromise: (id: string) => void;
  openOperations: () => void;
  promises: PaymentPromise[];
  collectionTasks: CollectionTask[];
  invoiceDisputes: InvoiceDispute[];
}) {
  const overdueInvoices = invoices
    .filter(
      (invoice) =>
        ["pending", "promised"].includes(invoice.status) &&
        daysFromDue(invoice.dueAt, today) > 0,
    )
    .sort(
      (a, b) =>
        daysFromDue(b.dueAt, today) - daysFromDue(a.dueAt, today),
    );
  const priorities = overdueInvoices.slice(0, 3);
  const prioritizedAmount = addAmounts(
    priorities.map((invoice) => outstanding(invoice)),
    currency,
  );
  const totalAtRisk = addAmounts(
    overdueInvoices.map((invoice) => outstanding(invoice)),
    currency,
  );
  const protectedShare =
    totalAtRisk > 0 ? Math.round((prioritizedAmount / totalAtRisk) * 100) : 0;
  const brokenPromises = promises.filter(
    (promise) =>
      promise.status === "broken" ||
      (promise.status === "active" && promise.promisedFor < today),
  ).length;
  const dueTasks = collectionTasks.filter(
    (task) =>
      !task.completedAt &&
      (task.dueAt ?? task.scheduledFor ?? today) <= today,
  ).length;
  const openDisputes = invoiceDisputes.filter(
    (dispute) => dispute.status !== "resolved",
  ).length;

  return (
    <section className="panel focus-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">FOCO DE HOY</span>
          <h2>
            {priorities.length
              ? `${priorities.length} cobros prioritarios`
              : "Cartera vencida bajo control"}
          </h2>
        </div>
        <span className="focus-count">
          {formatMoney(
            prioritizedAmount,
            currency,
          )}
        </span>
      </div>
      <div className="focus-list">
        {priorities.map((invoice, index) => (
          <CollectionPriorityRow
            key={invoice.id}
            client={clients.find((item) => item.id === invoice.clientId)!}
            invoice={invoice}
            index={index}
            today={today}
            markPaid={markPaid}
            addPromise={addPromise}
          />
        ))}
      </div>
      <div className="focus-tip">
        <Sparkles size={15} />
        <span>
          {priorities.length
            ? `Estas cuentas concentran el ${protectedShare}% de la cartera vencida.`
            : "No hay facturas vencidas en la ventana actual."}
          {" "}
          {brokenPromises} promesas incumplidas · {dueTasks} tareas vencidas ·{" "}
          {openDisputes} disputas abiertas.
        </span>
        {(dueTasks > 0 || openDisputes > 0) && (
          <button type="button" onClick={openOperations}>
            Abrir bandeja operativa
          </button>
        )}
      </div>
    </section>
  );
}
