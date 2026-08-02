// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import { LocalCobraClaroProvider } from "../../application/providers/LocalCobraClaroProvider";
import { CustomerPortalView } from "./CustomerPortalView";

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

function renderPortal() {
  return render(
    <LocalCobraClaroProvider repository={new MemoryRepository()}>
      <CustomerPortalView />
    </LocalCobraClaroProvider>,
  );
}

describe("CustomerPortalView", () => {
  it("renderiza la vista previa del portal con el primer cliente de la semilla demo", () => {
    renderPortal();
    expect(screen.getByText("Vista previa del portal")).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Comercial San Martín" }),
    ).toBeTruthy();
    expect(screen.getByText(/documentos pendientes/)).toBeTruthy();
  });

  it("lista la factura pendiente del cliente y bloquea el enlace en runtime local", () => {
    renderPortal();
    expect(screen.getByText("F001-00842")).toBeTruthy();
    const copyButton = screen.getByRole("button", { name: /Copiar enlace/ });
    expect((copyButton as HTMLButtonElement).disabled).toBe(true);
  });
});
