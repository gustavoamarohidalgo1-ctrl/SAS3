// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import { LocalCobraClaroProvider } from "../../application/providers/LocalCobraClaroProvider";
import { OperationsView } from "./OperationsView";

afterEach(cleanup);

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

beforeEach(() => {
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: new MemoryStorage(),
  });
});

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

function renderOperations() {
  return render(
    <LocalCobraClaroProvider repository={new MemoryRepository()}>
      <OperationsView />
    </LocalCobraClaroProvider>,
  );
}

describe("OperationsView", () => {
  it("renderiza la agenda operativa con las tareas de la semilla demo", () => {
    renderOperations();
    expect(screen.getByRole("heading", { name: "Un solo lugar para decidir el día" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Calendario financiero" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: /acciones pendientes/ }),
    ).toBeTruthy();
    expect(
      screen.getAllByText(/Contactar por factura F001-/).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText("Promesa de pago incumplida").length,
    ).toBeGreaterThan(0);
  });

  it("muestra el panel de disputas sin incidencias registradas", () => {
    renderOperations();
    expect(
      screen.getByRole("heading", { name: /incidencias de facturación/ }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Registrar disputa/ }),
    ).toBeTruthy();
  });

  it("completa una tarea local al pulsar el botón de completar", () => {
    renderOperations();
    const before = screen.getAllByLabelText("Completar tarea");
    fireEvent.click(before[0]);
    expect(screen.getAllByLabelText("Completar tarea").length).toBe(
      before.length - 1,
    );
  });

  it("despliega el formulario de nueva disputa con las facturas abiertas", () => {
    renderOperations();
    fireEvent.click(screen.getByRole("button", { name: /Registrar disputa/ }));
    expect(screen.getByLabelText("Motivo")).toBeTruthy();
    expect(
      screen.getByRole("option", { name: "F001-00842" }),
    ).toBeTruthy();
  });
});
