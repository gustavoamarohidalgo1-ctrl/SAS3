// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { navigation } from "../../../app/navigation";
import { WorkspacePageHeading } from "./WorkspacePageHeading";

afterEach(cleanup);

function renderHeading(
  routeStatus: "matched" | "disabled" | "not-found",
  view: "dashboard" | "portfolio" = "dashboard",
  onImport = vi.fn(),
) {
  render(
    <WorkspacePageHeading
      dateHeading="DOMINGO, 2 DE AGOSTO"
      metadata={navigation.find((item) => item.id === view)!}
      routeStatus={routeStatus}
      userName="Ana Torres"
      view={view}
      onImport={onImport}
    />,
  );
  return onImport;
}

describe("WorkspacePageHeading", () => {
  it("saluda en resumen y muestra la acción de cartera", async () => {
    renderHeading("matched");
    expect(screen.getByRole("heading", { name: "Buenos días, Ana" })).toBeTruthy();
    cleanup();
    const onImport = renderHeading("matched", "portfolio");
    await userEvent.setup().click(screen.getByRole("button", { name: /Importar CSV/u }));
    expect(onImport).toHaveBeenCalledOnce();
  });

  it("explica rutas inexistentes y capacidades deshabilitadas", () => {
    renderHeading("not-found");
    expect(screen.getByRole("heading", { name: "Página no encontrada" })).toBeTruthy();
    cleanup();
    renderHeading("disabled");
    expect(screen.getByRole("heading", { name: "Capacidad no disponible" })).toBeTruthy();
  });
});
