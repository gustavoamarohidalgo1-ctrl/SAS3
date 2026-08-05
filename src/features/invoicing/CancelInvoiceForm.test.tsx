// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CancelInvoiceForm } from "./CancelInvoiceForm";

afterEach(cleanup);

describe("CancelInvoiceForm", () => {
  it("confirma el motivo y permite volver", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <CancelInvoiceForm
        invoiceNumber="F001-20"
        busy={false}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );

    fireEvent.change(screen.getByLabelText("Motivo de anulación"), {
      target: { value: "Factura duplicada" },
    });
    fireEvent.submit(screen.getByRole("form", { name: "Anular factura F001-20" }));
    expect(onConfirm).toHaveBeenCalledWith("Factura duplicada");

    fireEvent.click(screen.getByRole("button", { name: "Volver" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("bloquea el envío mientras la anulación está en curso", () => {
    render(
      <CancelInvoiceForm
        invoiceNumber="F001-21"
        busy
        onCancel={() => undefined}
        onConfirm={async () => undefined}
      />,
    );

    expect(screen.getByRole("button", { name: "Anulando…" })).toHaveProperty(
      "disabled",
      true,
    );
  });
});
