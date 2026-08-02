import type { CobraClaroStore } from "./CobraClaroContext";

export const localOperationalActions: Pick<
  CobraClaroStore,
  | "completeCollectionTask"
  | "createInvoiceDispute"
  | "updateInvoiceDispute"
  | "saveCollectionRule"
> = {
  async completeCollectionTask() {
    throw new Error("Las tareas locales se gestionan en este navegador.");
  },
  async createInvoiceDispute() {
    throw new Error("Las disputas locales se gestionan en este navegador.");
  },
  async updateInvoiceDispute() {
    throw new Error("Las disputas locales se gestionan en este navegador.");
  },
  async saveCollectionRule() {
    throw new Error("Las estrategias locales se gestionan en este navegador.");
  },
};
