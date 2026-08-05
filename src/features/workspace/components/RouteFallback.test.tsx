// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DemoCapabilityNotice,
  RouteFallback,
  ViewLoading,
} from "./RouteFallback";

afterEach(cleanup);

describe("route fallback components", () => {
  it("distingue capacidad deshabilitada y permite recuperar", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(<RouteFallback status="disabled" onContinue={onContinue} />);
    expect(screen.getByRole("alert").textContent).toContain("Capacidad no disponible");
    await user.click(screen.getByRole("button", { name: "Ir a una página disponible" }));
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("presenta ruta desconocida, carga y aviso demo accesibles", () => {
    const { rerender } = render(
      <RouteFallback status="not-found" onContinue={() => undefined} />,
    );
    expect(screen.getByRole("alert").textContent).toContain("Página no encontrada");
    rerender(<ViewLoading />);
    expect(screen.getByRole("status").textContent).toContain("Cargando módulo");
    rerender(<DemoCapabilityNotice>Solo usa datos sintéticos.</DemoCapabilityNotice>);
    expect(screen.getByRole("status").textContent).toContain("Vista demostrativa");
  });
});
