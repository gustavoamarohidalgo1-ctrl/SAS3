// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ClientActivityPage } from "../../domain/contracts/WorkspaceGateway";
import { ClientActivityPanel } from "./ClientActivityPanel";

afterEach(cleanup);

const firstPage: ClientActivityPage = {
  items: [
    {
      id: "payment-1",
      key: "payment:1",
      kind: "payment",
      occurredAt: "2026-07-29T12:00:00Z",
      title: "Pago de F001",
      detail: "transfer",
      amount: 100,
      currency: "PEN",
    },
  ],
  hasMore: true,
  nextCursor: {
    occurredAt: "2026-07-29T12:00:00Z",
    key: "payment:1",
  },
};

describe("ClientActivityPanel", () => {
  it("loads the authoritative history and follows its cursor", async () => {
    const loadPage = vi
      .fn()
      .mockResolvedValueOnce(firstPage)
      .mockResolvedValueOnce({
        items: [
          {
            id: "invoice-1",
            key: "invoice:1",
            kind: "invoice",
            occurredAt: "2026-07-20T12:00:00Z",
            title: "Factura F001",
            detail: "Vence 2026-07-30",
          },
        ],
        hasMore: false,
      } satisfies ClientActivityPage);

    render(
      <ClientActivityPanel
        client={{
          id: "client-1",
          name: "Cliente Uno",
          ruc: "20123456789",
          contact: "Ana",
          phone: "+51999999999",
          creditLimit: 1000,
          creditCurrency: "PEN",
          salesperson: "Ada",
          risk: "healthy",
        }}
        locale="es-PE"
        loadPage={loadPage}
        onClose={() => undefined}
      />,
    );

    expect(await screen.findByText("Pago de F001")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Ver más" }));
    expect(await screen.findByText("Factura F001")).toBeTruthy();
    await waitFor(() =>
      expect(loadPage).toHaveBeenLastCalledWith({
        clientId: "client-1",
        pageSize: 25,
        cursor: firstPage.nextCursor,
      }),
    );
    expect(screen.queryByRole("button", { name: "Ver más" })).toBeNull();
  });

  it("reports a failed initial request without inventing activity", async () => {
    render(
      <ClientActivityPanel
        client={{
          id: "client-1",
          name: "Cliente Uno",
          ruc: "",
          contact: "",
          phone: "",
          creditLimit: 0,
          creditCurrency: "PEN",
          salesperson: "",
          risk: "watch",
        }}
        locale="es-PE"
        loadPage={() => Promise.reject(new Error("Historial no disponible"))}
        onClose={() => undefined}
      />,
    );
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Historial no disponible",
    );
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("closes with Escape", async () => {
    const onClose = vi.fn();
    render(
      <ClientActivityPanel
        client={{
          id: "client-1",
          name: "Cliente Uno",
          ruc: "",
          contact: "",
          phone: "",
          creditLimit: 0,
          creditCurrency: "PEN",
          salesperson: "",
          risk: "healthy",
        }}
        locale="es-PE"
        loadPage={() => Promise.resolve({ items: [], hasMore: false })}
        onClose={onClose}
      />,
    );
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });
});
