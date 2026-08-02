// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import { LocalCobraClaroProvider } from "../../application/providers/LocalCobraClaroProvider";
import { TemplateDraftPanel } from "./TemplateDraftPanel";

afterEach(cleanup);

class MemoryRepository implements CobraClaroRepository {
  value: CobraClaroSnapshot | null = null;
  load() {
    return this.value;
  }
  save(snapshot: CobraClaroSnapshot) {
    this.value = structuredClone(snapshot);
  }
  clear() {
    this.value = null;
  }
}

function renderTemplateDraftPanel() {
  return render(
    <LocalCobraClaroProvider repository={new MemoryRepository()}>
      <TemplateDraftPanel />
    </LocalCobraClaroProvider>,
  );
}

describe("TemplateDraftPanel", () => {
  it("renderiza el editor con la vista previa de la plantilla por defecto", () => {
    renderTemplateDraftPanel();
    expect(
      screen.getByRole("heading", { name: "Editor y vista previa" }),
    ).toBeTruthy();
    expect(
      screen.getAllByText(
        "Hola {{contacto}}, te recordamos la factura {{factura}}.",
      ).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText("Variables: contacto, factura")).toBeTruthy();
  });

  it("actualiza las variables detectadas al editar el contenido", () => {
    renderTemplateDraftPanel();
    fireEvent.change(screen.getByLabelText("Contenido"), {
      target: { value: "Hola {{nombre}}, tu saldo vence pronto." },
    });
    expect(screen.getByText("Variables: nombre")).toBeTruthy();
  });

  it("deshabilita el guardado cuando el runtime local no tiene proveedor", () => {
    renderTemplateDraftPanel();
    expect(
      (screen.getByRole("button", { name: /Guardar/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});
