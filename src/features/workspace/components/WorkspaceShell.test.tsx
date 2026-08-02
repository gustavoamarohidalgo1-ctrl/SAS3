// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginScreen, Sidebar, Topbar } from "./WorkspaceShell";
import { DemoSafetyBanner } from "./DemoSafetyBanner";

afterEach(cleanup);

describe("WorkspaceShell", () => {
  it("se anuncia como nota informativa sin colisionar con los toasts", () => {
    render(<DemoSafetyBanner />);
    expect(screen.getByRole("note").textContent).toContain(
      "No importes información personal o financiera real",
    );
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("mantiene el acceso local explícito y protegido", async () => {
    const login = vi.fn().mockResolvedValue(undefined);
    render(<LoginScreen runtime="local" onLogin={login} />);

    expect(
      screen.getByRole("heading", { name: "Tu cartera, bajo control." }),
    ).toBeTruthy();
    expect(screen.getByText("Sesión privada y protegida")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ingresar" }));
    await vi.waitFor(() =>
      expect(login).toHaveBeenCalledWith(
        "administrador@distribuidorasur.pe",
        "piloto123",
      ),
    );
  });

  it("reduce el menú operativo y conserva las rutas por capacidad", () => {
    const setView = vi.fn();
    render(
      <Sidebar
        view="dashboard"
        setView={setView}
        open
        close={vi.fn()}
        planName="Crecimiento"
        organizationName="Distribuidora Sur"
        userName="Gustavo R."
        userRole="owner"
      />,
    );

    expect(screen.getByText("PRINCIPAL")).toBeTruthy();
    expect(screen.getByText("OPERACIÓN")).toBeTruthy();
    expect(screen.getByText("ADMINISTRACIÓN")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Meta 2031" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Cartera" }));
    expect(setView).toHaveBeenCalledWith("portfolio");
  });

  it("expone búsqueda y acciones principales con nombres accesibles", () => {
    const onSearch = vi.fn();
    const onNewInvoice = vi.fn();
    render(
      <Topbar
        openMenu={vi.fn()}
        onNewInvoice={onNewInvoice}
        onLogout={vi.fn()}
        search=""
        onSearch={onSearch}
      />,
    );

    fireEvent.change(
      screen.getByRole("textbox", {
        name: "Buscar cliente, RUC o factura",
      }),
      { target: { value: "Mercado" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Nueva factura" }));

    expect(onSearch).toHaveBeenCalledWith("Mercado");
    expect(onNewInvoice).toHaveBeenCalledOnce();
  });
});
