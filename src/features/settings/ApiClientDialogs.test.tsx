// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientCreateDialog } from "./ApiClientDialogs";
import { ApiClientSecretDialog } from "./ApiClientSecretDialog";

afterEach(cleanup);

describe("API client dialogs", () => {
  it("crea una credencial con alcance mínimo configurable", async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(
      <ApiClientCreateDialog
        busy={false}
        error="Aviso previo"
        onClose={onClose}
        onCreate={onCreate}
      />,
    );
    expect(screen.getByText("Aviso previo")).toBeTruthy();
    await user.type(screen.getByLabelText("Nombre del integrador"), "ERP Norte");
    await user.selectOptions(screen.getByLabelText("Entorno"), "production");
    expect(screen.getByText(/cartera real autorizada/u)).toBeTruthy();
    await user.type(screen.getByLabelText("Contacto operativo"), "Ana API");
    await user.type(screen.getByLabelText("Correo operativo"), "api@example.test");
    await user.clear(screen.getByLabelText("Solicitudes por minuto"));
    await user.type(screen.getByLabelText("Solicitudes por minuto"), "300");
    await user.selectOptions(screen.getByLabelText("Vigencia"), "180");
    await user.click(screen.getByLabelText(/Riesgo de clientes/u));
    await user.click(screen.getByLabelText(/Resumen de cartera/u));
    await user.click(screen.getByRole("button", { name: "Crear credencial" }));
    expect(onCreate).toHaveBeenCalledWith({
      name: "ERP Norte",
      environment: "production",
      contactName: "Ana API",
      contactEmail: "api@example.test",
      scopes: ["client-risks:read"],
      requestsPerMinute: 300,
      validityDays: 180,
    });
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("deshabilita creación mientras procesa", () => {
    render(
      <ApiClientCreateDialog
        busy
        onClose={() => undefined}
        onCreate={async () => undefined}
      />,
    );
    expect(screen.getByRole("button", { name: "Crear credencial" }))
      .toHaveProperty("disabled", true);
    expect(screen.getByText(/Sandbox entrega únicamente/u)).toBeTruthy();
  });

  it("muestra, copia y descarta el secreto de una sola vista", async () => {
    const user = userEvent.setup();
    const onCopy = vi.fn().mockResolvedValue(undefined);
    const onDismiss = vi.fn();
    const { rerender } = render(
      <ApiClientSecretDialog
        secret={{
          id: "api-1",
          keyPrefix: "cc_live",
          apiKey: "cc_live_secret",
          revealedAt: "2026-08-02T00:00:00Z",
        }}
        copied={false}
        onCopy={onCopy}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByText("cc_live_secret")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Copiar clave" }));
    expect(onCopy).toHaveBeenCalled();
    rerender(
      <ApiClientSecretDialog
        secret={{
          id: "api-1",
          keyPrefix: "cc_live",
          apiKey: "cc_live_secret",
          revealedAt: "2026-08-02T00:00:00Z",
        }}
        copied
        onCopy={onCopy}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByRole("button", { name: "Copiada" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ya la guardé" }));
    expect(onDismiss).toHaveBeenCalled();
  });
});
