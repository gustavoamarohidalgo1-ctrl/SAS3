import type {
  BankMovement,
  Client,
  Invoice,
  Payment,
  SalesOrder,
  TeamMember,
} from "../../domain/models";
import { suggestBankMatch } from
  "../../modules/reconciliation/application/suggestBankMatch";

export function buildSalesMetrics(input: {
  clients: Client[];
  invoices: Invoice[];
  payments: Payment[];
  salesOrders: SalesOrder[];
  teamMembers: TeamMember[];
}) {
  return input.teamMembers.map((member) => {
    const orders = input.salesOrders.filter(
      (order) => order.salespersonId === member.id,
    );
    const clientIds = new Set(input.clients
      .filter((client) => client.salespersonId === member.id)
      .map((client) => client.id));
    const invoices = input.invoices.filter(
      (invoice) => clientIds.has(invoice.clientId),
    );
    const invoiceIds = new Set(invoices.map((invoice) => invoice.id));
    return {
      member,
      orders: orders.length,
      approved: orders.filter((order) =>
        ["approved", "fulfilled"].includes(order.status)
      ).length,
      amount: orders.filter((order) =>
        ["approved", "fulfilled"].includes(order.status)
      )
        .reduce((total, order) => total + order.amount, 0),
      recovered: input.payments.filter(
        (payment) => invoiceIds.has(payment.invoiceId),
      ).reduce((total, payment) => total + payment.amount, 0),
      portfolio: invoices.filter(
        (invoice) => ["pending", "promised"].includes(invoice.status),
      ).reduce(
        (total, invoice) =>
          total + (invoice.outstandingAmount ?? invoice.amount),
        0,
      ),
    };
  }).filter((metric) =>
    metric.orders > 0 || metric.portfolio > 0 || metric.recovered > 0
  );
}

export function buildReconciliationSuggestions(
  movements: BankMovement[],
  invoices: Invoice[],
) {
  return movements.filter((movement) =>
    movement.status === "pending" && movement.direction === "credit"
  ).map((movement) => {
    const suggestion = suggestBankMatch(movement, invoices);
    const invoice = suggestion
      ? invoices.find((item) => item.id === suggestion.invoiceId)
      : undefined;
    return { movement, suggestion, invoice };
  }).filter((item) => item.suggestion && item.invoice).slice(0, 10);
}
