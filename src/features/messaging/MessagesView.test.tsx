// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import { LocalCobraClaroProvider } from "../../application/providers/LocalCobraClaroProvider";
import { MessagesView } from "./MessagesView";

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

function renderMessages() {
  return render(
    <LocalCobraClaroProvider repository={new MemoryRepository()}>
      <MessagesView />
    </LocalCobraClaroProvider>,
  );
}

describe("MessagesView", () => {
  it("renderiza la bandeja de conversaciones con el provider local sin explotar", () => {
    renderMessages();
    expect(
      screen.getByRole("heading", { name: "Conversaciones" }),
    ).toBeTruthy();
    expect(
      screen.getAllByText("Comercial San Martín").length,
    ).toBeGreaterThan(0);
  });

  it("muestra el estado sin proveedor y la plantilla aprobada de la semilla local", () => {
    renderMessages();
    expect(screen.getByText("Sin proveedor activo")).toBeTruthy();
    expect(
      screen.getByText("La conversación comenzará con una plantilla aprobada."),
    ).toBeTruthy();
    const select = screen.getByLabelText(
      "Plantilla de WhatsApp",
    ) as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(
      screen.getByRole("option", { name: /recordatorio_factura/ }),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText("Enviar plantilla") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});
