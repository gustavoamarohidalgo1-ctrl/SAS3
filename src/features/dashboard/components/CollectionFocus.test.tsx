// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CollectionFocus } from "./CollectionFocus";

afterEach(cleanup);

describe("CollectionFocus", () => {
  it("offers the next collection actions and opens the operational inbox", async () => {
    const markPaid = vi.fn();
    const addPromise = vi.fn();
    const openOperations = vi.fn();
    render(
      <CollectionFocus
        clients={[
          {
            id: "client-1",
            name: "Cliente Prioritario",
            ruc: "20123456789",
            contact: "Ana",
            phone: "+51999999999",
            creditLimit: 2000,
            creditCurrency: "PEN",
            salesperson: "Ada",
            risk: "critical",
          },
        ]}
        invoices={[
          {
            id: "invoice-1",
            number: "F001",
            clientId: "client-1",
            issuedAt: "2026-06-01",
            dueAt: "2026-07-01",
            amount: 1000,
            outstandingAmount: 750,
            currency: "PEN",
            status: "pending",
          },
        ]}
        currency="PEN"
        today="2026-07-29"
        markPaid={markPaid}
        addPromise={addPromise}
        openOperations={openOperations}
        promises={[]}
        collectionTasks={[
          {
            id: "task-1",
            invoiceId: "invoice-1",
            title: "Llamar",
            priority: "high",
            dueAt: "2026-07-28T10:00:00Z",
            createdAt: "2026-07-20T10:00:00Z",
          },
        ]}
        invoiceDisputes={[]}
      />,
    );

    await userEvent.click(
      screen.getByTitle("Registrar promesa de pago"),
    );
    await userEvent.click(screen.getByTitle("Marcar como pagada"));
    await userEvent.click(
      screen.getByRole("button", { name: "Abrir bandeja operativa" }),
    );

    expect(addPromise).toHaveBeenCalledWith("invoice-1");
    expect(markPaid).toHaveBeenCalledWith("invoice-1");
    expect(openOperations).toHaveBeenCalledOnce();
    expect(screen.getByText(/1 tareas vencidas/)).toBeTruthy();
  });
});
