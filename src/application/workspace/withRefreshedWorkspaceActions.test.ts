import { describe, expect, it, vi } from "vitest";
import type { CobraClaroStore } from "../providers/CobraClaroContext";
import { withRefreshedWorkspaceActions } from "./withRefreshedWorkspaceActions";

function baseActions() {
  return {
    createInvoice: vi.fn().mockResolvedValue(undefined),
    registerPayment: vi.fn().mockResolvedValue(undefined),
    registerBulkPayments: vi.fn().mockResolvedValue(undefined),
    registerPromise: vi.fn().mockResolvedValue(undefined),
    reviewTaxDocument: vi.fn().mockResolvedValue({}),
    reviewBankMovement: vi.fn().mockResolvedValue({}),
    completeCollectionTask: vi.fn().mockResolvedValue(undefined),
    createInvoiceDispute: vi.fn().mockResolvedValue(undefined),
    updateInvoiceDispute: vi.fn().mockResolvedValue(undefined),
    saveCollectionRule: vi.fn().mockResolvedValue(undefined),
    importCsv: vi.fn(),
  } satisfies Pick<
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
}

describe("withRefreshedWorkspaceActions", () => {
  it("refresca el workspace después de cada comando envuelto", async () => {
    const actions = baseActions();
    const refresh = vi.fn().mockResolvedValue(undefined);
    const order: string[] = [];
    actions.createInvoice.mockImplementation(async () => {
      order.push("command");
    });
    const refreshAfter = async <T,>(action: () => Promise<T>) => {
      const result = await action();
      order.push("refresh");
      await refresh();
      return result;
    };
    const wrapped = withRefreshedWorkspaceActions(
      actions,
      refresh,
      refreshAfter,
    );

    await wrapped.createInvoice({
      number: "F001-1",
      clientId: "client-1",
      dueAt: "2026-08-31",
      amount: 10,
      currency: "PEN",
    });

    expect(actions.createInvoice).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(order).toEqual(["command", "refresh"]);
  });

  it("refresca tras importar solo cuando hubo filas importadas", async () => {
    const actions = baseActions();
    const refresh = vi.fn().mockResolvedValue(undefined);
    const refreshAfter = async <T,>(action: () => Promise<T>) => action();
    const wrapped = withRefreshedWorkspaceActions(
      actions,
      refresh,
      refreshAfter,
    );

    actions.importCsv.mockResolvedValue({ imported: 0, skipped: 1, errors: [] });
    await wrapped.importCsv("csv");
    expect(refresh).not.toHaveBeenCalled();

    actions.importCsv.mockResolvedValue({ imported: 3, skipped: 0, errors: [] });
    const result = await wrapped.importCsv("csv");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(result.imported).toBe(3);
  });
});
