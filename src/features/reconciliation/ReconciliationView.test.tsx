// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import { LocalCobraClaroProvider } from "../../application/providers/LocalCobraClaroProvider";
import { ReconciliationView } from "./ReconciliationView";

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

function renderReconciliation() {
  return render(
    <LocalCobraClaroProvider repository={new MemoryRepository()}>
      <ReconciliationView />
    </LocalCobraClaroProvider>,
  );
}

describe("ReconciliationView", () => {
  it("renderiza la demo local de conciliación con el extracto de ejemplo", () => {
    renderReconciliation();
    expect(
      screen.getByRole("heading", {
        name: "Prueba el matching explicable con un CSV",
      }),
    ).toBeTruthy();
    const textarea = screen.getByDisplayValue(/F001-00802/);
    expect(textarea).toBeTruthy();
    expect(screen.getByText("Sube un extracto")).toBeTruthy();
  });

  it("encuentra coincidencias del extracto contra la cartera de la semilla demo", () => {
    renderReconciliation();
    fireEvent.click(
      screen.getByRole("button", { name: /Buscar coincidencias/ }),
    );
    expect(
      screen.getByText("F001-00802 · Distribuciones El Sol"),
    ).toBeTruthy();
    expect(screen.getByText("Transferencia cliente")).toBeTruthy();
    expect(screen.getAllByText(/% coincidencia/).length).toBeGreaterThan(0);
  });
});
