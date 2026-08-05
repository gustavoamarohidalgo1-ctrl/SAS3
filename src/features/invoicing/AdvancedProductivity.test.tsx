// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Client, Invoice, Payment, PaymentPromise } from "../../domain/models";
import { DeferredPaymentToast } from "./DeferredPaymentToast";
import { InvoiceHistoryPanel } from "./InvoiceHistoryPanel";
import { SavedPortfolioViews } from "./SavedPortfolioViews";
import { ImportMappingPanel } from "./modals/ImportMappingPanel";
import { useDeferredBulkPayments } from "./useDeferredBulkPayments";

const client: Client = {
  id: "client-1", name: "Mercado Norte", ruc: "20123456789", contact: "Ana",
  phone: "999111222", creditLimit: 5000, creditCurrency: "PEN",
  salesperson: "Luis", risk: "watch",
};
const invoice: Invoice = {
  id: "invoice-1", number: "F001-10", clientId: client.id,
  issuedAt: "2026-07-01", dueAt: "2026-07-31", amount: 1200,
  outstandingAmount: 800, currency: "PEN", status: "promised",
};
const payment: Payment = {
  id: "payment-1", invoiceId: invoice.id, amount: 400, currency: "PEN",
  paidAt: "2026-07-15", method: "transfer", reference: "OP-10",
};
const promise: PaymentPromise = {
  id: "promise-1", invoiceId: invoice.id, promisedFor: "2026-08-05",
  promisedAmount: 800, currency: "PEN", status: "active", createdAt: "2026-07-20",
};

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, value); },
  };
}

beforeEach(() => {
  Object.defineProperty(window, "localStorage", { configurable: true, value: memoryStorage() });
  vi.stubGlobal("crypto", { randomUUID: vi.fn(() => "generated-id") });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("flujos avanzados de productividad", () => {
  it("guarda, aplica y elimina vistas de cartera", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    render(<SavedPortfolioViews current={{
      search: "Mercado", status: "overdue", sort: "delay-desc",
      columns: { client: true, invoice: true, due: true, amount: true, status: true },
    }} onApply={onApply} />);

    await user.click(screen.getByText("Vistas"));
    await user.type(screen.getByPlaceholderText("Ej. Vencidas críticas"), "Críticas");
    await user.click(screen.getByRole("button", { name: "Guardar vista actual" }));
    await user.click(screen.getByRole("button", { name: "Críticas" }));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({
      id: "generated-id", name: "Críticas", sort: "delay-desc",
    }));
    expect(window.localStorage.getItem("cobraclaro:saved-portfolio-views")).toContain("Críticas");

    await user.click(screen.getByRole("button", { name: "Eliminar vista Críticas" }));
    expect(screen.getByText("Aún no guardaste combinaciones de filtros.")).toBeTruthy();
  });

  it("mapea encabezados y conserva perfiles reutilizables", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(<ImportMappingPanel
      content={"RUC Cliente,Documento,Total,Fecha,Fecha límite\n201,F1,100,2026-01-01,2026-01-30"}
      onChange={onChange} />);
    await user.click(screen.getByText("Mapear columnas y reutilizar configuración"));
    const selects = screen.getAllByRole("combobox");
    await user.selectOptions(selects[0], "RUC Cliente");
    await user.selectOptions(selects[1], "Documento");
    await user.click(screen.getByRole("button", { name: "Aplicar mapeo" }));
    expect(onChange).toHaveBeenCalledWith(expect.stringContaining("ruc,factura"));

    await user.type(screen.getByPlaceholderText("Ej. ERP Norte"), "ERP Norte");
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    expect(window.localStorage.getItem("cobraclaro:import-mappings")).toContain("ERP Norte");

    rerender(<ImportMappingPanel content={"ruc,factura,monto,emision,vencimiento\n201,F2,20,2026-01-01,2026-01-02"}
      onChange={onChange} />);
    expect(screen.getByText("Configuración guardada")).toBeTruthy();
  });

  it("presenta el expediente y guarda una nota operativa", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<InvoiceHistoryPanel invoice={invoice} client={client} payments={[payment]}
      promises={[promise]} locale="es-PE" onClose={onClose} />);
    expect(screen.getByRole("heading", { name: "F001-10" })).toBeTruthy();
    expect(screen.getByText("Pago registrado")).toBeTruthy();
    expect(screen.getByText("Promesa registrada")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Contexto para la próxima gestión…"), {
      target: { value: "Llamar el lunes" },
    });
    expect(window.localStorage.getItem("cobraclaro:invoice-note:invoice-1")).toBe("Llamar el lunes");
    await user.click(screen.getByRole("button", { name: "Cerrar historial de factura" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("permite deshacer el lote o ejecutarlo tras la ventana de gracia", async () => {
    vi.useFakeTimers();
    const registerBulkPayments = vi.fn().mockResolvedValue(undefined);
    const onComplete = vi.fn();
    const onError = vi.fn();
    const callbacks = { invoices: [invoice], registerBulkPayments, onComplete, onError };
    const { result } = renderHook(() => useDeferredBulkPayments(callbacks));

    await act(() => result.current.schedule([invoice.id], "transfer", "LOTE-1"));
    expect(result.current.pending?.invoiceIds).toEqual([invoice.id]);
    act(() => result.current.undo());
    act(() => vi.advanceTimersByTime(8_000));
    expect(registerBulkPayments).not.toHaveBeenCalled();

    await act(() => result.current.schedule([invoice.id], "transfer", "LOTE-2"));
    await act(async () => { await vi.advanceTimersByTimeAsync(8_000); });
    expect(registerBulkPayments).toHaveBeenCalledWith([invoice.id], "transfer", "LOTE-2");
    expect(onComplete).toHaveBeenCalledWith(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it("cubre la confirmación visual del lote diferido", async () => {
    const user = userEvent.setup();
    const onUndo = vi.fn();
    render(<DeferredPaymentToast count={2} onUndo={onUndo} />);
    await user.click(screen.getByRole("button", { name: "Deshacer" }));
    expect(onUndo).toHaveBeenCalledOnce();
  });

  it("no rearma el temporizador si React entrega callbacks nuevos", async () => {
    vi.useFakeTimers();
    const firstCommand = vi.fn().mockResolvedValue(undefined);
    const secondCommand = vi.fn().mockResolvedValue(undefined);
    const onComplete = vi.fn();
    const { result, rerender } = renderHook(
      ({ command }) => useDeferredBulkPayments({
        invoices: [invoice], registerBulkPayments: command,
        onComplete, onError: vi.fn(),
      }),
      { initialProps: { command: firstCommand } },
    );
    await act(() => result.current.schedule([invoice.id], "cash", "LOTE-3"));
    act(() => vi.advanceTimersByTime(4_000));
    rerender({ command: secondCommand });
    await act(async () => vi.advanceTimersByTimeAsync(4_000));

    expect(firstCommand).not.toHaveBeenCalled();
    expect(secondCommand).toHaveBeenCalledOnce();
    expect(onComplete).toHaveBeenCalledOnce();
  });
});
