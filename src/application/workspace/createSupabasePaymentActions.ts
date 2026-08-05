import type { CoreWorkspaceCommandGateway } from "../../domain/contracts/WorkspaceGateway";
import { ApplicationError } from "../../domain/errors/ApplicationError";
import type { CurrentUser, Invoice } from "../../domain/models";
import { authorize } from "../../modules/identity/domain/permissions";
import type { CobraClaroStore } from "../providers/CobraClaroContext";

type PaymentActions = Pick<
  CobraClaroStore,
  "registerPayment" | "registerBulkPayments" | "registerPromise"
>;

interface Dependencies {
  commandGateway: CoreWorkspaceCommandGateway;
  createId: () => string;
  invoices: Invoice[];
  user: CurrentUser | null;
  workspaceLoaded: boolean;
}

function invoiceFrom(invoices: Invoice[], invoiceId: string) {
  const invoice = invoices.find((item) => item.id === invoiceId);
  if (!invoice) {
    throw new ApplicationError("INVOICE_NOT_FOUND", "La factura no existe.", 404);
  }
  return invoice;
}

export function createSupabasePaymentActions({
  commandGateway, createId, invoices, user, workspaceLoaded,
}: Dependencies): PaymentActions {
  return {
    async registerPayment(invoiceId, amount, method, reference) {
      authorize(user, "payment:register");
      if (!workspaceLoaded) throw new ApplicationError("TENANT_CONTEXT_MISSING",
        "El espacio de trabajo no está cargado.", 503, { retriable: true });
      const invoice = invoiceFrom(invoices, invoiceId);
      await commandGateway.registerPayment({
        commandId: createId(), invoiceId, amount,
        currency: invoice.currency, method, reference,
      });
    },
    async registerBulkPayments(invoiceIds, method, reference) {
      authorize(user, "payment:register");
      if (!workspaceLoaded) throw new ApplicationError("TENANT_CONTEXT_MISSING",
        "El espacio de trabajo no está cargado.", 503, { retriable: true });
      const uniqueIds = [...new Set(invoiceIds)];
      if (!uniqueIds.length || uniqueIds.length !== invoiceIds.length) {
        throw new ApplicationError("VALIDATION_FAILED",
          "El lote debe contener facturas únicas.", 422);
      }
      const payments = uniqueIds.map((invoiceId) => {
        const invoice = invoiceFrom(invoices, invoiceId);
        return { invoiceId, amount: invoice.outstandingAmount ?? invoice.amount,
          currency: invoice.currency };
      });
      await commandGateway.registerBulkPayment({
        commandId: createId(), payments, method, reference,
      });
    },
    async registerPromise(invoiceId, promisedFor, promisedAmount, note) {
      authorize(user, "promise:register");
      const invoice = invoiceFrom(invoices, invoiceId);
      await commandGateway.registerPromise({
        commandId: createId(), invoiceId, promisedFor, promisedAmount,
        currency: invoice.currency, note,
      });
    },
  };
}
