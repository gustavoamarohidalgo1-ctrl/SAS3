// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  initialClients,
  initialInvoices,
} from "../../../application/workspace/demoSeed";
import { PaymentModal } from "./PaymentModal";

afterEach(cleanup);

describe("PaymentModal", () => {
  it("renderiza el registro de cobro con el saldo de la factura demo", () => {
    const invoice = initialInvoices.find((item) => item.id === "inv-001")!;
    const client = initialClients.find((item) => item.id === invoice.clientId)!;

    render(
      <PaymentModal
        invoice={invoice}
        client={client}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("dialog", { name: "F001-00842" }),
    ).toBeTruthy();
    expect(screen.getByText(/Comercial San Martín/)).toBeTruthy();
    expect(screen.getByLabelText("Monto recibido")).toHaveProperty(
      "value",
      "8420",
    );
    expect(
      screen.getByRole("button", { name: "Confirmar pago" }),
    ).toBeTruthy();
  });
});
