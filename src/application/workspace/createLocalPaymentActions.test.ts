import { describe, expect, it, vi } from "vitest";
import type { CobraClaroSnapshot } from "../../domain/contracts/CobraClaroRepository";
import type { Invoice } from "../../domain/models";
import { createLocalPaymentActions } from "./createLocalPaymentActions";

const invoice = (id: string): Invoice => ({
  id, number: id, clientId: "client-1", issuedAt: "2026-07-01",
  dueAt: "2026-07-31", amount: 100, outstandingAmount: 100,
  currency: "PEN", status: "pending",
});

function setup() {
  let sequence = 0;
  let state: CobraClaroSnapshot = {
    invoices: [invoice("invoice-1"), invoice("invoice-2")],
    payments: [], promises: [], evaluations: [], processedCommands: [], outbox: [],
  };
  const updateState = vi.fn((transform: (value: CobraClaroSnapshot) => CobraClaroSnapshot) => {
    state = transform(state);
  });
  const actions = createLocalPaymentActions({
    user: {
      id: "owner-1", name: "Owner", email: "owner@example.test",
      organizationName: "Canary", role: "owner",
    },
    state, updateState, createId: () => `id-${++sequence}`,
    now: () => new Date("2026-08-03T12:00:00Z"),
  });
  return { actions, updateState, state: () => state };
}

describe("pagos masivos locales", () => {
  it("registra el lote con una sola actualización atómica", async () => {
    const context = setup();
    await context.actions.registerBulkPayments(
      ["invoice-1", "invoice-2"], "transfer", "LOTE-1",
    );
    expect(context.updateState).toHaveBeenCalledOnce();
    expect(context.state().payments).toHaveLength(2);
    expect(context.state().invoices.every((item) => item.status === "paid")).toBe(true);
  });

  it("revierte todo el lote si una factura no existe", async () => {
    const context = setup();
    await expect(context.actions.registerBulkPayments(
      ["invoice-1", "missing"], "cash",
    )).rejects.toThrow("no existe");
    expect(context.state().payments).toHaveLength(0);
    expect(context.state().invoices[0].status).toBe("pending");
  });
});
