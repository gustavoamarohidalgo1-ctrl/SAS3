// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthoritativeReconciliationView } from "./AuthoritativeReconciliationView";

const state = vi.hoisted(() => ({
  movements: [{
    id: "movement-1",
    providerKey: "bank-test",
    externalId: "external-1",
    occurredAt: "2026-08-02T10:00:00Z",
    amount: 100,
    currency: "PEN",
    direction: "credit",
    reference: "F001-1",
    status: "pending",
    createdAt: "2026-08-02T10:00:00Z",
  }],
  refresh: vi.fn().mockResolvedValue(undefined),
  review: vi.fn().mockResolvedValue(undefined),
  sync: vi.fn().mockResolvedValue({ jobId: "12345678-abcd" }),
}));

vi.mock("../../application/providers/CobraClaroSlices", () => ({
  useCobraClaroSession: () => ({ today: "2026-08-02" }),
  useCobraClaroPortfolio: () => ({
    clients: [{
      id: "client-1", name: "Cliente Norte", ruc: "201", contact: "Ana",
      phone: "519", creditLimit: 1000, creditCurrency: "PEN",
      salesperson: "Carlos", risk: "healthy",
    }],
    invoices: [{
      id: "invoice-1", number: "F001-1", clientId: "client-1",
      issuedAt: "2026-07-01", dueAt: "2026-08-01", amount: 100,
      outstandingAmount: 100, currency: "PEN", status: "pending",
    }],
  }),
  useCobraClaroOperations: () => ({
    bankMovements: state.movements,
    refreshWorkspace: state.refresh,
    reviewBankMovement: state.review,
    syncBankMovements: state.sync,
  }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  state.movements = [{
    id: "movement-1",
    providerKey: "bank-test",
    externalId: "external-1",
    occurredAt: "2026-08-02T10:00:00Z",
    amount: 100,
    currency: "PEN",
    direction: "credit",
    reference: "F001-1",
    status: "pending",
    createdAt: "2026-08-02T10:00:00Z",
  }];
});

describe("AuthoritativeReconciliationView", () => {
  it("sincroniza, actualiza, concilia e ignora con motivo", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "alert").mockImplementation(() => undefined);
    vi.spyOn(window, "prompt").mockReturnValue("Movimiento duplicado");
    render(<AuthoritativeReconciliationView />);
    expect(screen.getByRole("heading", {
      name: "1 movimientos requieren revisión",
    })).toBeTruthy();
    expect(screen.getByText(/Referencia y monto exactos/u)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Sincronizar" }));
    await waitFor(() => expect(state.sync).toHaveBeenCalledWith(
      "2026-08-01", "2026-08-02",
    ));
    expect(window.alert).toHaveBeenCalledWith(
      "Sincronización bancaria encolada: 12345678.",
    );
    await user.click(screen.getByRole("button", { name: "Actualizar" }));
    await waitFor(() => expect(state.refresh).toHaveBeenCalled());

    await user.click(screen.getByRole("button", { name: "Confirmar pago" }));
    await waitFor(() => expect(state.review).toHaveBeenCalledWith(
      "movement-1", "reconcile", "invoice-1",
    ));
    await user.click(screen.getByRole("button", { name: "Ignorar" }));
    await waitFor(() => expect(state.review).toHaveBeenCalledWith(
      "movement-1", "ignore", undefined, "Movimiento duplicado",
    ));
  });

  it("valida el motivo y presenta el estado vacío", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "prompt").mockReturnValue("x");
    const { rerender } = render(<AuthoritativeReconciliationView />);
    await user.click(screen.getByRole("button", { name: "Ignorar" }));
    expect(screen.getByText(/motivo debe tener entre 3 y 500/u)).toBeTruthy();

    state.movements = [];
    rerender(<AuthoritativeReconciliationView />);
    expect(screen.getByText("Conciliación al día")).toBeTruthy();
  });
});
