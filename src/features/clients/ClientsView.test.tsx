// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Client } from "../../domain/models";
import { ClientsView } from "./ClientsView";

const mocks = vi.hoisted(() => ({
  saveClient: vi.fn().mockResolvedValue(undefined),
  archiveClient: vi.fn().mockResolvedValue(undefined),
  recordConsent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../application/providers/CobraClaroCapabilities", () => ({
  useClientsCapability: () => ({
    clients: [],
    currency: "PEN",
    runtime: "supabase",
    user: { role: "admin" },
    saveClient: mocks.saveClient,
    archiveClient: mocks.archiveClient,
    recordWhatsappConsent: mocks.recordConsent,
  }),
}));
vi.mock("../../app/router", () => ({
  useAppRouter: () => ({ search: "?q=Norte" }),
}));
vi.mock("./ClientCard", () => ({
  ClientCard: (props: {
    item: { client: Client };
    onEdit: () => void;
    onArchive: () => void;
    onHistory: () => void;
    onConsent?: () => void;
  }) => <article data-testid="client-card">
    {props.item.client.name}
    <button onClick={props.onEdit}>Editar mock</button>
    <button onClick={props.onArchive}>Archivar mock</button>
    <button onClick={props.onHistory}>Historial mock</button>
    <button onClick={props.onConsent}>Consentimiento mock</button>
  </article>,
}));
vi.mock("./ClientForm", () => ({
  ClientForm: (props: {
    client?: Client;
    onCancel: () => void;
    onSave: (draft: object) => void;
  }) => <div data-testid="client-form">
    {props.client?.name ?? "nuevo"}
    <button onClick={() => props.onSave({ name: "Guardado" })}>Guardar mock</button>
    <button onClick={props.onCancel}>Cancelar mock</button>
  </div>,
}));
vi.mock("./ContactConsentForm", () => ({
  ContactConsentForm: (props: {
    onCancel: () => void;
    onSubmit: (granted: boolean, source: "written", evidence: string) => Promise<void>;
  }) => <div data-testid="consent-form">
    <button onClick={() => void props.onSubmit(true, "written", "evidence-1")}>Enviar consentimiento</button>
    <button onClick={props.onCancel}>Cerrar consentimiento</button>
  </div>,
}));
vi.mock("./ClientActivityPanel", () => ({
  ClientActivityPanel: (props: { onClose: () => void }) => (
    <div data-testid="activity-panel"><button onClick={props.onClose}>Cerrar historial</button></div>
  ),
}));

const client: Client = {
  id: "client-1",
  name: "Distribuidora Norte",
  ruc: "20123456789",
  contact: "Ana",
  phone: "51999999999",
  creditLimit: 1000,
  creditCurrency: "PEN",
  salesperson: "Carlos",
  risk: "healthy",
};
const page = {
  items: [{
    client,
    outstandingAmount: 100,
    availableCredit: 900,
    openInvoiceCount: 0,
    overdueInvoiceCount: 0,
    worstDelayDays: 0,
    risk: "healthy" as const,
  }],
  hasMore: true,
  nextCursor: { nameKey: "norte", id: client.id },
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ClientsView", () => {
  it("consulta, pagina y opera el directorio autoritativo", async () => {
    const user = userEvent.setup();
    const loadClientPage = vi.fn().mockResolvedValue(page);
    render(
      <ClientsView
        taxIdLabel="RUC"
        locale="es-PE"
        loadClientPage={loadClientPage}
        loadClientActivityPage={vi.fn()}
      />,
    );
    expect(await screen.findByTestId("client-card")).toBeTruthy();
    expect(loadClientPage).toHaveBeenCalledWith({
      search: "Norte", pageSize: 24, cursor: undefined,
    });

    await user.click(screen.getByRole("button", { name: "Siguiente" }));
    await waitFor(() => expect(loadClientPage).toHaveBeenCalledWith({
      search: "Norte", pageSize: 24, cursor: page.nextCursor,
    }));
    await user.click(screen.getByRole("button", { name: "Anterior" }));

    await user.click(screen.getByRole("button", { name: "Crear cliente" }));
    expect(screen.getByTestId("client-form").textContent).toContain("nuevo");
    await user.click(screen.getByRole("button", { name: "Guardar mock" }));
    await waitFor(() => expect(mocks.saveClient).toHaveBeenCalled());

    await user.click(screen.getByRole("button", { name: "Editar mock" }));
    expect(screen.getByTestId("client-form").textContent).toContain(client.name);
    await user.click(screen.getByRole("button", { name: "Cancelar mock" }));

    await user.click(screen.getByRole("button", { name: "Archivar mock" }));
    await waitFor(() => expect(mocks.archiveClient).toHaveBeenCalledWith(client.id));
    await user.click(screen.getByRole("button", { name: "Historial mock" }));
    expect(screen.getByTestId("activity-panel")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cerrar historial" }));
    await user.click(screen.getByRole("button", { name: "Consentimiento mock" }));
    await user.click(screen.getByRole("button", { name: "Enviar consentimiento" }));
    await waitFor(() => expect(mocks.recordConsent).toHaveBeenCalledWith(
      client.id, true, "written", "evidence-1",
    ));
  });

  it("muestra un directorio vacío y un error de consulta", async () => {
    const loadClientPage = vi.fn().mockRejectedValue(new Error("Sin conexión"));
    render(
      <ClientsView
        taxIdLabel="RUC"
        locale="es-PE"
        loadClientPage={loadClientPage}
        loadClientActivityPage={vi.fn()}
      />,
    );
    expect(await screen.findByText("Sin conexión")).toBeTruthy();
    expect(screen.getByText("No encontramos clientes")).toBeTruthy();
  });
});
