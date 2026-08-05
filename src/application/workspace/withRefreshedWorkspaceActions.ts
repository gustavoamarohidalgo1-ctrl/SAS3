import type { CobraClaroStore } from "../providers/CobraClaroContext";

// Comandos que deben refrescar el workspace al completarse. La envoltura es
// React-free: el provider la memoriza por separado (useMemo) para que las
// porciones del store conserven su identidad cuando el store se recalcula por
// un cambio ajeno (carga, paginación, suscripción).
type RefreshedWorkspaceActions = Pick<
  CobraClaroStore,
  | "createInvoice"
  | "registerPayment"
  | "registerBulkPayments"
  | "registerPromise"
  | "reviewTaxDocument"
  | "reviewBankMovement"
  | "completeCollectionTask"
  | "createInvoiceDispute"
  | "updateInvoiceDispute"
  | "saveCollectionRule"
  | "importCsv"
>;

export function withRefreshedWorkspaceActions(
  actions: RefreshedWorkspaceActions,
  refresh: () => Promise<void>,
  refreshAfter: <T>(action: () => Promise<T>) => Promise<T>,
): RefreshedWorkspaceActions {
  return {
    createInvoice: (...args) =>
      refreshAfter(() => actions.createInvoice(...args)),
    registerPayment: (...args) =>
      refreshAfter(() => actions.registerPayment(...args)),
    registerBulkPayments: (...args) =>
      refreshAfter(() => actions.registerBulkPayments(...args)),
    registerPromise: (...args) =>
      refreshAfter(() => actions.registerPromise(...args)),
    reviewTaxDocument: (...args) =>
      refreshAfter(() => actions.reviewTaxDocument(...args)),
    reviewBankMovement: (...args) =>
      refreshAfter(() => actions.reviewBankMovement(...args)),
    completeCollectionTask: (...args) =>
      refreshAfter(() => actions.completeCollectionTask(...args)),
    createInvoiceDispute: (...args) =>
      refreshAfter(() => actions.createInvoiceDispute(...args)),
    updateInvoiceDispute: (...args) =>
      refreshAfter(() => actions.updateInvoiceDispute(...args)),
    saveCollectionRule: (...args) =>
      refreshAfter(() => actions.saveCollectionRule(...args)),
    async importCsv(...args) {
      const result = await actions.importCsv(...args);
      if (result.imported > 0) await refresh();
      return result;
    },
  };
}
