// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorkspaceApp from "./WorkspaceApp";

const state = vi.hoisted(() => ({
  pathname: "/resumen",
  store: {} as Record<string, unknown>,
  navigate: vi.fn(),
}));

vi.mock("../../application/providers/CobraClaroProvider", () => ({
  useCobraClaro: () => state.store,
}));
vi.mock("../../app/router", () => ({
  useAppRouter: () => ({
    pathname: state.pathname,
    search: "",
    navigate: state.navigate,
  }),
}));
vi.mock("./components/WorkspaceShell", () => ({
  LoginScreen: ({ onLogin }: { onLogin: () => Promise<void> }) => (
    <button onClick={() => void onLogin()}>Login mock</button>
  ),
  Sidebar: () => <aside>Sidebar mock</aside>,
  Topbar: (props: {
    openMenu: () => void;
    onNewInvoice: () => void;
    onLogout: () => void;
    onSearch: (value: string) => void;
  }) => <div>
    <button onClick={props.openMenu}>Menú mock</button>
    <button onClick={props.onNewInvoice}>Nueva factura mock</button>
    <button onClick={props.onLogout}>Salir mock</button>
    <button onClick={() => props.onSearch("buscar")}>Buscar mock</button>
  </div>,
}));
vi.mock("./components/DemoSafetyBanner", () => ({
  DemoSafetyBanner: () => <div>Demo segura</div>,
}));
vi.mock("./components/WorkspacePageHeading", () => ({
  WorkspacePageHeading: ({ onImport }: { onImport: () => void }) => (
    <button onClick={onImport}>Importar mock</button>
  ),
}));
vi.mock("./WorkspaceViews", () => ({
  WorkspaceViews: (props: {
    onPayment: (id: string) => void;
    onPromise: (id: string) => void;
    onReset: () => Promise<void>;
    onEvaluation: (input: {
      clientId: string;
      requestedAmount: number;
      currency: "PEN";
      score: number;
      rationale: string;
      recommendation: "approve";
      modelVersion: string;
      inputs: Record<string, number>;
    }) => Promise<unknown>;
  }) => <div>
    <button onClick={() => props.onPayment("invoice-1")}>Pago mock</button>
    <button onClick={() => props.onPromise("invoice-1")}>Promesa mock</button>
    <button onClick={() => void props.onReset()}>Reset mock</button>
    <button onClick={() => void props.onEvaluation({
      clientId: "client-1",
      requestedAmount: 100,
      currency: "PEN",
      score: 80,
      rationale: "historial",
      recommendation: "approve",
      modelVersion: "v1",
      inputs: {},
    })}>Evaluar mock</button>
  </div>,
}));
vi.mock("../invoicing/modals/NewInvoiceModal", () => ({
  NewInvoiceModal: (props: {
    onClose: () => void;
    onCreate: (input: {
      number: string; clientId: string; dueAt: string; amount: number; currency: "PEN";
    }) => Promise<void>;
  }) => <div data-testid="new-invoice">
    <button onClick={() => void props.onCreate({
      number: "F1", clientId: "client-1", dueAt: "2026-09-01", amount: 100, currency: "PEN",
    })}>Crear mock</button>
    <button onClick={props.onClose}>Cerrar factura mock</button>
  </div>,
}));
vi.mock("../invoicing/modals/ImportModal", () => ({
  ImportModal: (props: {
    onClose: () => void;
    onImport: (csv: string) => Promise<unknown>;
  }) => <div data-testid="import-modal">
    <button onClick={() => void props.onImport("csv")}>Ejecutar importación mock</button>
    <button onClick={props.onClose}>Cerrar importación mock</button>
  </div>,
}));
vi.mock("../invoicing/modals/PaymentModal", () => ({
  PaymentModal: (props: {
    onClose: () => void;
    onSubmit: (amount: number, method: "transfer", reference: string) => Promise<void>;
  }) => <div data-testid="payment-modal">
    <button onClick={() => void props.onSubmit(50, "transfer", "ref-1")}>Registrar pago mock</button>
    <button onClick={props.onClose}>Cerrar pago mock</button>
  </div>,
}));
vi.mock("../invoicing/modals/PromiseModal", () => ({
  PromiseModal: (props: {
    onClose: () => void;
    onSubmit: (date: string, amount: number, note: string) => Promise<void>;
  }) => <div data-testid="promise-modal">
    <button onClick={() => void props.onSubmit("2026-09-01", 25, "nota")}>Registrar promesa mock</button>
    <button onClick={props.onClose}>Cerrar promesa mock</button>
  </div>,
}));

function workspaceStore(overrides: Record<string, unknown> = {}) {
  const client = {
    id: "client-1", name: "Cliente", ruc: "201", contact: "Ana", phone: "519",
    creditLimit: 1000, creditCurrency: "PEN", salesperson: "Carlos", risk: "healthy",
  };
  return {
    clients: [client],
    invoices: [{
      id: "invoice-1", number: "F1", clientId: client.id,
      issuedAt: "2026-08-01", dueAt: "2026-09-01", amount: 100,
      currency: "PEN", status: "pending",
    }],
    currency: "PEN",
    region: { locale: "es-PE", timezone: "America/Lima" },
    today: "2026-08-02",
    user: { name: "Ana Torres", organizationName: "Empresa", role: "owner" },
    loading: false,
    workspaceError: null,
    runtime: "local",
    subscription: { planName: "Piloto" },
    enabledCapabilities: ["dashboard", "portfolio", "settings"],
    login: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    createInvoice: vi.fn().mockResolvedValue(undefined),
    registerPayment: vi.fn().mockResolvedValue(undefined),
    registerPromise: vi.fn().mockResolvedValue(undefined),
    addEvaluation: vi.fn().mockResolvedValue({ decision: "approved" }),
    importCsv: vi.fn().mockResolvedValue({ imported: 2, skipped: 0, errors: [] }),
    loadClientPage: vi.fn(),
    resetDemo: vi.fn().mockResolvedValue(undefined),
    refreshWorkspace: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.pathname = "/resumen";
});

describe("WorkspaceApp", () => {
  it("presenta carga y autenticación", async () => {
    state.store = workspaceStore({ loading: true });
    const { rerender } = render(<WorkspaceApp />);
    expect(screen.getByRole("heading", { name: /Preparando tu espacio/u })).toBeTruthy();

    const login = vi.fn().mockResolvedValue(undefined);
    state.store = workspaceStore({ user: null, login });
    rerender(<WorkspaceApp />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Login mock" }));
    expect(login).toHaveBeenCalled();
  });

  it("orquesta acciones, modales, errores y navegación", async () => {
    const user = userEvent.setup();
    const store = workspaceStore({ workspaceError: "Fallo temporal" });
    state.store = store;
    render(<WorkspaceApp />);
    expect(screen.getByText("Demo segura")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(store.refreshWorkspace).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Buscar mock" }));
    expect(state.navigate).not.toHaveBeenCalledWith("/cartera");
    await user.click(screen.getByRole("button", { name: "Salir mock" }));
    expect(store.logout).toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Nueva factura mock" }));
    await user.click(screen.getByRole("button", { name: "Crear mock" }));
    await waitFor(() => expect(store.createInvoice).toHaveBeenCalled());

    await user.click(screen.getByRole("button", { name: "Importar mock" }));
    await user.click(screen.getByRole("button", { name: "Ejecutar importación mock" }));
    await waitFor(() => expect(store.importCsv).toHaveBeenCalledWith("csv"));

    await user.click(screen.getByRole("button", { name: "Pago mock" }));
    await user.click(screen.getByRole("button", { name: "Registrar pago mock" }));
    await waitFor(() => expect(store.registerPayment).toHaveBeenCalled());

    await user.click(screen.getByRole("button", { name: "Promesa mock" }));
    await user.click(screen.getByRole("button", { name: "Registrar promesa mock" }));
    await waitFor(() => expect(store.registerPromise).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Reset mock" }));
    await user.click(screen.getByRole("button", { name: "Evaluar mock" }));
    await waitFor(() => expect(store.addEvaluation).toHaveBeenCalled());
  });
});
