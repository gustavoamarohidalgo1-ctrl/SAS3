import type { CobraClaroSnapshot } from "../../domain/contracts/CobraClaroRepository";
import type { CurrentUser } from "../../domain/models";
import { authorize } from "../../modules/identity/domain/permissions";
import { registerPromise as executeRegisterPromise } from "../../modules/collections/application/registerPromise";
import { registerPayment as executeRegisterPayment } from "../../modules/payments/application/registerPayment";
import type { CobraClaroStore } from "../providers/CobraClaroContext";

type PaymentActions = Pick<
  CobraClaroStore,
  "registerPayment" | "registerBulkPayments" | "registerPromise"
>;

interface Dependencies {
  user: CurrentUser | null;
  state: CobraClaroSnapshot;
  updateState: (transform: (current: CobraClaroSnapshot) => CobraClaroSnapshot) => void;
  createId: () => string;
  now: () => Date;
}

export function createLocalPaymentActions({
  user, state, updateState, createId, now,
}: Dependencies): PaymentActions {
  const invoiceFrom = (snapshot: CobraClaroSnapshot, invoiceId: string) => {
    const invoice = snapshot.invoices.find((item) => item.id === invoiceId);
    if (!invoice) throw new Error("La factura no existe.");
    return invoice;
  };
  const paymentCommand = (
    snapshot: CobraClaroSnapshot, invoiceId: string, amount: number,
    method: Parameters<PaymentActions["registerPayment"]>[2],
    reference: string | undefined, occurredAt: string,
  ) => {
    const invoice = invoiceFrom(snapshot, invoiceId);
    return executeRegisterPayment(snapshot, {
      commandId: createId(), eventId: createId(), paymentId: `pay-${createId()}`,
      invoiceId, amount, currency: invoice.currency, method, reference, occurredAt,
    });
  };
  return {
    async registerPayment(invoiceId, amount, method, reference) {
      authorize(user, "payment:register");
      invoiceFrom(state, invoiceId);
      updateState((current) => paymentCommand(
        current, invoiceId, amount, method, reference, now().toISOString(),
      ));
    },
    async registerBulkPayments(invoiceIds, method, reference) {
      authorize(user, "payment:register");
      const uniqueIds = [...new Set(invoiceIds)];
      if (!uniqueIds.length || uniqueIds.length !== invoiceIds.length) {
        throw new Error("El lote debe contener facturas únicas.");
      }
      const occurredAt = now().toISOString();
      updateState((current) => uniqueIds.reduce((next, invoiceId) => {
        const invoice = invoiceFrom(next, invoiceId);
        const amount = invoice.outstandingAmount ?? invoice.amount;
        return paymentCommand(next, invoiceId, amount, method, reference, occurredAt);
      }, current));
    },
    async registerPromise(invoiceId, promisedFor, promisedAmount, note) {
      authorize(user, "promise:register");
      const invoice = invoiceFrom(state, invoiceId);
      updateState((current) => executeRegisterPromise(current, {
        commandId: createId(), eventId: createId(), promiseId: `promise-${createId()}`,
        invoiceId, promisedFor, promisedAmount, currency: invoice.currency,
        note, occurredAt: now().toISOString(),
      }));
    },
  };
}
