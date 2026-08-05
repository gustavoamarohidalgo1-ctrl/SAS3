// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Client } from "../../../domain/models";
import { ImportModal } from "./ImportModal";
import { NewInvoiceModal } from "./NewInvoiceModal";
import { PaymentModal } from "./PaymentModal";
import { PromiseModal } from "./PromiseModal";

const client: Client = {
  id: "client-1",
  name: "Distribuidora Norte",
  ruc: "20123456789",
  contact: "Ana Torres",
  phone: "51999999999",
  creditLimit: 10_000,
  creditCurrency: "PEN",
  salesperson: "Carlos",
  risk: "healthy",
};

afterEach(cleanup);

describe("invoice modals", () => {
  it("importa el CSV editable y presenta resultados acotados", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onImport = vi.fn().mockResolvedValue({
      imported: 2,
      skipped: 1,
      errors: ["fila 4 inválida", "fila 5 inválida", "fila 6 inválida", "fila 7 inválida", "oculta"],
    });
    render(<ImportModal onClose={onClose} onImport={onImport} />);
    const csv = "ruc,factura,monto,emision,vencimiento\n201,F1,100,2026-08-01,2026-08-31";
    await user.type(screen.getByLabelText("Vista previa editable"), csv);
    await user.click(screen.getByRole("button", { name: /Validar e importar/u }));
    await waitFor(() => expect(onImport).toHaveBeenCalledWith(csv));
    expect(await screen.findByText("2 importadas · 1 duplicadas")).toBeTruthy();
    expect(screen.queryByText("oculta")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("presenta una importación grande en cola", async () => {
    const user = userEvent.setup();
    render(<ImportModal
      onClose={() => undefined}
      onImport={async () => ({
        imported: 0,
        skipped: 0,
        errors: [],
        queued: true,
        jobId: "job-123",
      })}
    />);
    await user.click(screen.getByRole("button", { name: /Validar e importar/u }));
    expect(await screen.findByText("Importación grande en cola")).toBeTruthy();
    expect(screen.getByText("Proceso: job-123")).toBeTruthy();
  });

  it("busca un cliente y crea una factura normalizada", async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const loadClientPage = vi.fn().mockResolvedValue({
      items: [{
        client,
        outstandingAmount: 0,
        availableCredit: 10_000,
        openInvoiceCount: 0,
        overdueInvoiceCount: 0,
        worstDelayDays: 0,
        risk: "healthy",
      }],
      hasMore: false,
    });
    render(
      <NewInvoiceModal
        clients={[client]}
        currency="PEN"
        loadClientPage={loadClientPage}
        onClose={() => undefined}
        onCreate={onCreate}
      />,
    );
    await user.type(screen.getByLabelText("Número de factura"), " F001-10 ");
    await user.type(screen.getByLabelText("Buscar cliente"), "Norte");
    await waitFor(() => expect(loadClientPage).toHaveBeenLastCalledWith({
      search: "Norte",
      pageSize: 24,
    }));
    await user.type(screen.getByLabelText("Monto (PEN)"), "125.50");
    fireEvent.change(screen.getByLabelText("Vencimiento"), {
      target: { value: "2026-09-15" },
    });
    await user.click(screen.getByRole("button", { name: "Guardar factura" }));
    expect(onCreate).toHaveBeenCalledWith({
      number: "F001-10",
      clientId: "client-1",
      dueAt: "2026-09-15",
      amount: 125.5,
      currency: "PEN",
    });
  });

  it("muestra un fallo de búsqueda de clientes", async () => {
    render(
      <NewInvoiceModal
        clients={[]}
        currency="USD"
        loadClientPage={vi.fn().mockRejectedValue(new Error("Directorio no disponible"))}
        onClose={() => undefined}
        onCreate={async () => undefined}
      />,
    );
    expect(await screen.findByText("Directorio no disponible")).toBeTruthy();
  });

  it("registra una promesa editada y permite cerrar", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(
      <PromiseModal
        invoice={{
          id: "invoice-1",
          number: "F001-1",
          clientId: client.id,
          issuedAt: "2026-08-01",
          dueAt: "2026-08-15",
          amount: 500,
          outstandingAmount: 300,
          currency: "PEN",
          status: "pending",
        }}
        client={client}
        today="2026-08-02"
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );
    fireEvent.change(screen.getByLabelText("Fecha comprometida"), {
      target: { value: "2026-08-20" },
    });
    fireEvent.change(screen.getByLabelText("Monto prometido"), {
      target: { value: "200" },
    });
    fireEvent.change(screen.getByLabelText("Nota"), {
      target: { value: "Transferencia" },
    });
    await user.click(screen.getByRole("button", { name: "Guardar promesa" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(
      "2026-08-20", 200, "Transferencia",
    ));
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("registra un pago parcial con su medio y referencia", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(
      <PaymentModal
        invoice={{
          id: "invoice-2",
          number: "F001-2",
          clientId: client.id,
          issuedAt: "2026-08-01",
          dueAt: "2026-08-31",
          amount: 500,
          outstandingAmount: 300,
          currency: "PEN",
          status: "pending",
        }}
        client={client}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.change(screen.getByLabelText("Monto recibido"), {
      target: { value: "125.50" },
    });
    fireEvent.change(screen.getByLabelText("Medio de pago"), {
      target: { value: "yape" },
    });
    fireEvent.change(screen.getByLabelText("Número de operación (opcional)"), {
      target: { value: "YAPE-123" },
    });
    fireEvent.submit(screen.getByRole("dialog"));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(125.5, "yape", "YAPE-123"));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalled();
  });
});
