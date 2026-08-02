import { describe, expect, it, vi } from "vitest";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import type { CurrentUser } from "../../domain/models";
import { createLocalWorkspaceActions } from "./createLocalWorkspaceActions";
import {
  initialClients,
  initialLocalSnapshot,
  loadLocalSnapshot,
  localRegion,
  normalizeLocalSnapshot,
} from "./localWorkspaceState";

const owner: CurrentUser = {
  id: "demo-owner",
  name: "Owner",
  email: "owner@example.test",
  role: "owner",
  organizationName: "Demo",
};

describe("estado local compatible", () => {
  it("migra moneda, saldos y promesas vencidas de snapshots anteriores", () => {
    const legacy = structuredClone(initialLocalSnapshot);
    const pending = legacy.invoices.find(
      (invoice) => invoice.status !== "paid",
    )!;
    const paid = legacy.invoices.find((invoice) => invoice.status === "paid")!;
    delete pending.outstandingAmount;
    delete paid.outstandingAmount;
    legacy.promises = [
      {
        id: "legacy-promise",
        invoiceId: pending.id,
        promisedFor: "2026-07-01",
        promisedAmount: 100,
        currency: "PEN",
        status: "active",
        createdAt: "2026-06-30T00:00:00.000Z",
      },
    ];

    const migrated = normalizeLocalSnapshot(legacy, "2026-07-27");

    expect(
      migrated.invoices.find((invoice) => invoice.id === pending.id)
        ?.outstandingAmount,
    ).toBe(pending.amount);
    expect(
      migrated.invoices.find((invoice) => invoice.id === paid.id)
        ?.outstandingAmount,
    ).toBe(0);
    expect(migrated.promises[0]).toMatchObject({
      currency: "PEN",
      status: "broken",
    });
  });

  it("recupera la semilla si el repositorio local está corrupto", () => {
    const repository: CobraClaroRepository = {
      load: () => {
        throw new Error("corrupt");
      },
      save: vi.fn(),
      clear: vi.fn(),
    };
    expect(loadLocalSnapshot(repository, "2026-07-27")).toBe(
      initialLocalSnapshot,
    );
  });
});

describe("acciones del workspace local", () => {
  it("ejecuta pagos con reloj e identificadores inyectados", async () => {
    let state: CobraClaroSnapshot = structuredClone(initialLocalSnapshot);
    const invoice = state.invoices.find(
      (candidate) => candidate.status !== "paid",
    )!;
    let sequence = 0;
    const actions = createLocalWorkspaceActions({
      user: owner,
      state,
      clients: initialClients,
      region: localRegion,
      resetSnapshot: initialLocalSnapshot,
      updateState: (transform) => {
        state = transform(state);
      },
      createId: () => `deterministic-${++sequence}`,
      now: () => new Date("2026-07-27T12:00:00.000Z"),
      todayForTimeZone: vi.fn().mockReturnValue("2026-07-27"),
    });

    await actions.registerPayment(
      invoice.id,
      100,
      "transfer",
      "BCP-001",
    );

    expect(state.payments[0]).toMatchObject({
      id: "pay-deterministic-3",
      invoiceId: invoice.id,
      amount: 100,
      currency: invoice.currency,
      paidAt: "2026-07-27T12:00:00.000Z",
      reference: "BCP-001",
    });
    expect(state.processedCommands?.at(-1)).toBe("deterministic-1");
    expect(state.outbox?.at(-1)?.id).toBe("deterministic-2");
  });

  it("rechaza acciones sin sesión y restablece mediante el puerto de estado", async () => {
    let state = structuredClone(initialLocalSnapshot);
    const updateState = vi.fn(
      (transform: (current: CobraClaroSnapshot) => CobraClaroSnapshot) => {
        state = transform(state);
      },
    );
    const actions = createLocalWorkspaceActions({
      user: null,
      state,
      clients: initialClients,
      region: localRegion,
      resetSnapshot: initialLocalSnapshot,
      updateState,
      createId: () => "unused",
      now: () => new Date("2026-07-27T12:00:00.000Z"),
      todayForTimeZone: () => "2026-07-27",
    });

    await expect(
      actions.createInvoice({
        number: "F001-NEW",
        clientId: initialClients[0].id,
        dueAt: "2026-08-27",
        amount: 100,
        currency: "PEN",
      }),
    ).rejects.toThrow("iniciar sesión");
    await expect(actions.resetDemo()).rejects.toThrow("iniciar sesión");
    expect(updateState).not.toHaveBeenCalled();
  });
});
