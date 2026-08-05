// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { VisionView } from "./VisionView";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe("VisionView", () => {
  beforeEach(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: new MemoryStorage(),
    });
  });
  afterEach(cleanup);

  it("muestra la meta, actualiza métricas y conserva el avance", async () => {
    const user = userEvent.setup();
    render(<VisionView />);

    expect(screen.getByText(/plataforma líder de crédito/u)).toBeTruthy();
    expect(screen.getByRole("progressbar", {
      name: "Progreso de Empresas suscritas",
    }).getAttribute("value")).toBe("1");

    const companies = screen.getByLabelText("Empresas suscritas");
    await user.clear(companies);
    await user.type(companies, "25");
    await user.click(screen.getByRole("button", { name: "Guardar avance" }));
    expect(screen.getByRole("button", { name: "Avance guardado" })).toBeTruthy();
    expect(window.localStorage.getItem("cobraclaro-vision-metrics-v1")).toContain(
      '"companies":25',
    );

    await user.click(screen.getByRole("button", { name: /Validación en Perú/u }));
    expect(screen.getByRole("heading", { name: "1 de 5 hitos alcanzados" }))
      .toBeTruthy();
    expect(window.localStorage.getItem("cobraclaro-vision-milestones-v1")).toContain(
      '"completed":true',
    );
  });

  it("se recupera de almacenamiento local inválido", () => {
    window.localStorage.setItem("cobraclaro-vision-metrics-v1", "{invalid");
    window.localStorage.setItem("cobraclaro-vision-milestones-v1", "{invalid");
    render(<VisionView />);
    expect(screen.getByRole("heading", { name: "0 de 5 hitos alcanzados" }))
      .toBeTruthy();
  });
});
