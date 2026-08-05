// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    fireEvent.click(screen.getByRole("button", { name: "Mostrar contraseña" }));
    expect(screen.getByLabelText("Contraseña")).toHaveProperty("type", "text");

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

  it("permite contraer la navegación sin retirar sus destinos", () => {
    const toggle = vi.fn();
    render(<Sidebar view="dashboard" setView={vi.fn()} open={false} close={vi.fn()}
      planName="Crecimiento" organizationName="Distribuidora Sur"
      userName="Gustavo R." userRole="owner" collapsed onToggleCollapsed={toggle} />);
    fireEvent.click(screen.getByRole("button", { name: "Expandir navegación" }));
    expect(toggle).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Cartera" })).toBeTruthy();
  });

  it("expone búsqueda y acciones principales con nombres accesibles", () => {
    const onSearch = vi.fn();
    const onNewInvoice = vi.fn();
    const { rerender } = render(
      <Topbar
        openMenu={vi.fn()}
        onNewInvoice={onNewInvoice}
        onLogout={vi.fn()}
        search=""
        onSearch={onSearch}
      />,
    );

    fireEvent.change(
      screen.getByRole("combobox", {
        name: "Buscar cliente, RUC o factura",
      }),
      { target: { value: "Mercado" } },
    );
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(screen.getByRole("combobox", {
      name: "Buscar cliente, RUC o factura",
    })).toBe(document.activeElement);
    rerender(
      <Topbar
        openMenu={vi.fn()}
        onNewInvoice={onNewInvoice}
        onLogout={vi.fn()}
        search="Mercado"
        onSearch={onSearch}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    fireEvent.click(screen.getByRole("button", { name: "Nueva factura" }));

    expect(onSearch).toHaveBeenCalledWith("Mercado");
    expect(onSearch).toHaveBeenCalledWith("");
    expect(onNewInvoice).toHaveBeenCalledOnce();
  });

  it("busca globalmente y concentra alertas operativas", async () => {
    const select = vi.fn();
    const searchWorkspace = vi.fn().mockResolvedValue([{
      key: "invoice:1", kind: "invoice", title: "F001-10", detail: "Mercado Norte",
    }]);
    const { rerender } = render(<Topbar openMenu={vi.fn()} onNewInvoice={vi.fn()}
      onLogout={vi.fn()} search="" onSearch={vi.fn()} searchWorkspace={searchWorkspace}
      onSelectResult={select} notifications={[{
        id: "alert-1", kind: "invoice", severity: "warning", title: "Pago vencido",
        detail: "Requiere seguimiento", createdAt: "2026-08-02T10:00:00Z",
      }]} />);
    rerender(<Topbar openMenu={vi.fn()} onNewInvoice={vi.fn()} onLogout={vi.fn()}
      search="F001" onSearch={vi.fn()} searchWorkspace={searchWorkspace}
      onSelectResult={select} notifications={[{
        id: "alert-1", kind: "invoice", severity: "warning", title: "Pago vencido",
        detail: "Requiere seguimiento", createdAt: "2026-08-02T10:00:00Z",
      }]} />);
    await waitFor(() => expect(screen.getByRole("option", { name: /F001-10/u })).toBeTruthy());
    fireEvent.click(screen.getByRole("option", { name: /F001-10/u }));
    expect(select).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Notificaciones/u }));
    expect(screen.getByText("Pago vencido")).toBeTruthy();
  });
});
