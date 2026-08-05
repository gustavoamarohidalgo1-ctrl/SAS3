// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientPortfolioItem } from "../../domain/contracts/WorkspaceGateway";
import type { Client } from "../../domain/models";
import { ClientCard } from "./ClientCard";
import { ClientForm } from "./ClientForm";
import { ContactConsentForm } from "./ContactConsentForm";

const client: Client = {
  id: "client-1",
  name: "Distribuidora Norte",
  ruc: "20123456789",
  contact: "Ana Torres",
  phone: "51999999999",
  email: "ana@example.test",
  creditLimit: 10_000,
  creditCurrency: "PEN",
  salesperson: "Carlos",
  risk: "healthy",
};

const item: ClientPortfolioItem = {
  client,
  outstandingAmount: 2_500,
  availableCredit: 7_500,
  openInvoiceCount: 0,
  overdueInvoiceCount: 0,
  worstDelayDays: 0,
  risk: "healthy",
};

afterEach(cleanup);

describe("client components", () => {
  beforeEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
  });

  it("presenta riesgo, consentimiento y acciones administrativas", async () => {
    const user = userEvent.setup();
    const actions = {
      edit: vi.fn(), archive: vi.fn(), history: vi.fn(), consent: vi.fn(),
    };
    const { rerender } = render(
      <ClientCard
        item={item}
        taxIdLabel="RUC"
        mayManage
        busy={false}
        onEdit={actions.edit}
        onArchive={actions.archive}
        onHistory={actions.history}
        onConsent={actions.consent}
      />,
    );
    expect(screen.getByText("Saludable")).toBeTruthy();
    expect(screen.getByText(/sin consentimiento/u)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Copiar teléfono" }));
    await user.click(screen.getByRole("button", { name: "Ver historial" }));
    await user.click(screen.getByRole("button", { name: "Consentimiento" }));
    await user.click(screen.getByRole("button", { name: "Editar" }));
    await user.click(screen.getByRole("button", { name: `Archivar ${client.name}` }));
    expect(Object.values(actions).every((action) => action.mock.calls.length === 1))
      .toBe(true);

    rerender(
      <ClientCard
        item={{
          ...item,
          client: { ...client, whatsappOptInAt: "2026-08-01T10:00:00Z" },
          risk: "watch",
          openInvoiceCount: 2,
          overdueInvoiceCount: 1,
          worstDelayDays: 12,
        }}
        taxIdLabel="RUC"
        mayManage
        busy
        onEdit={actions.edit}
        onArchive={actions.archive}
        onHistory={actions.history}
      />,
    );
    expect(screen.getByText("Atención")).toBeTruthy();
    expect(screen.getByText(/atraso máximo 12 días/u)).toBeTruthy();
    expect(screen.getByRole("button", { name: `Archivar ${client.name}` }))
      .toHaveProperty("disabled", true);
  });

  it("crea y edita un cliente con sus preferencias", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(
      <ClientForm
        currency="PEN"
        taxIdLabel="RUC"
        busy={false}
        onCancel={onCancel}
        onSave={onSave}
      />,
    );
    await user.type(screen.getByLabelText("Razón social"), "Cliente Nuevo");
    await user.type(screen.getByLabelText("RUC"), "20999999999");
    await user.type(screen.getByLabelText("Contacto"), "Lucía");
    await user.type(screen.getByLabelText("Teléfono"), "51988888888");
    await user.type(screen.getByLabelText("Correo"), "lucia@example.test");
    await user.type(screen.getByLabelText("Límite de crédito"), "3500");
    await user.click(screen.getByLabelText("No contactar por canales automáticos"));
    await user.click(screen.getByRole("button", { name: "Guardar cliente" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      name: "Cliente Nuevo",
      creditLimit: 3500,
      doNotContact: true,
    }));
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCancel).toHaveBeenCalled();

    rerender(
      <ClientForm
        client={client}
        currency="USD"
        taxIdLabel="RUC"
        busy
        onCancel={onCancel}
        onSave={onSave}
      />,
    );
    expect(screen.getByRole("form", { name: "Editar cliente" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Guardando…" }))
      .toHaveProperty("disabled", true);
  });

  it("registra y revoca consentimiento, mostrando fallos seguros", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <ContactConsentForm client={client} onCancel={onCancel} onSubmit={onSubmit} />,
    );
    await user.selectOptions(screen.getByLabelText("Fuente"), "web_form");
    await user.type(screen.getByLabelText("Evidencia o referencia"), "ticket-123");
    await user.click(screen.getByRole("button", { name: "Registrar evento" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(
      true, "web_form", "ticket-123",
    ));
    await waitFor(() => expect(onCancel).toHaveBeenCalled());

    const failure = vi.fn().mockRejectedValue(new Error("Evidencia rechazada"));
    rerender(
      <ContactConsentForm
        client={{ ...client, whatsappOptInAt: "2026-08-01T10:00:00Z" }}
        onCancel={onCancel}
        onSubmit={failure}
      />,
    );
    await user.selectOptions(screen.getByLabelText("Decisión"), "revoke");
    await user.type(screen.getByLabelText("Evidencia o referencia"), "ticket-456");
    await user.click(screen.getByRole("button", { name: "Registrar evento" }));
    expect((await screen.findByRole("alert")).textContent)
      .toContain("Evidencia rechazada");
  });
});
