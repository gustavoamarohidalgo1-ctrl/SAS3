// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Client, Invoice } from "../../domain/models";
import { buildInvoiceCsv } from "./invoiceTableTools";
import { BulkPaymentModal } from "./modals/BulkPaymentModal";

afterEach(cleanup);

const client: Client = {
  id: "client-1", name: "Mercado Norte", ruc: "20123456789", contact: "Ana",
  phone: "999111222", creditLimit: 5000, creditCurrency: "PEN",
  salesperson: "Luis", risk: "healthy",
};
const invoices: Invoice[] = [{
  id: "invoice-1", number: "F001-10", clientId: client.id,
  issuedAt: "2026-07-01", dueAt: "2026-07-31", amount: 1200,
  currency: "PEN", status: "pending",
}];

describe("productividad de cartera", () => {
  it("genera un CSV legible por hojas de cálculo", () => {
    const csv = buildInvoiceCsv(invoices, [client]);
    expect(csv).toContain('"Factura","Cliente"');
    expect(csv).toContain('"F001-10","Mercado Norte","20123456789"');
  });

  it("exige confirmación antes de registrar pagos masivos", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<BulkPaymentModal invoices={invoices} clients={[client]}
      onClose={vi.fn()} onSubmit={onSubmit} />);
    const submit = screen.getByRole("button", { name: "Registrar 1 pago" });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    await user.type(screen.getByPlaceholderText("Operación, lote o conciliación"), "LOTE-21");
    await user.click(screen.getByRole("checkbox"));
    await user.click(submit);
    expect(onSubmit).toHaveBeenCalledWith("transfer", "LOTE-21");
  });
});
