// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import { LocalCobraClaroProvider } from "../../application/providers/LocalCobraClaroProvider";
import { useCobraClaro } from "../../application/providers/CobraClaroContext";
import { AutomationView } from "./AutomationView";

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

function AutomationHarness() {
  useCobraClaro();
  return <AutomationView />;
}

function renderAutomation() {
  return render(
    <LocalCobraClaroProvider repository={new MemoryRepository()}>
      <AutomationHarness />
    </LocalCobraClaroProvider>,
  );
}

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe("AutomationView", () => {
  beforeEach(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: new MemoryStorage(),
    });
  });

  it("renderiza la secuencia de cobranza local sin explotar", () => {
    renderAutomation();
    expect(
      screen.getByRole("heading", { name: "Secuencia de cobranza" }),
    ).toBeTruthy();
    expect(screen.getByText("Aviso preventivo")).toBeTruthy();
    expect(screen.getByText("Día de vencimiento")).toBeTruthy();
    expect(screen.getByText("Escalar a llamada")).toBeTruthy();
    expect(screen.getByText("+15 días")).toBeTruthy();
    expect(screen.getByText("Controles responsables activos")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Diseña el flujo antes de activarlo" })).toBeTruthy();
    expect(screen.getByLabelText("Secuencia visual de automatización")).toBeTruthy();
  });

  it("desactiva una estrategia local desde el interruptor", async () => {
    const user = userEvent.setup();
    renderAutomation();
    const toggle = screen.getByRole("checkbox", {
      name: "Activar Aviso preventivo",
    }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    await user.click(toggle);
    expect(toggle.checked).toBe(false);
  });

  it("añade un paso nuevo a la secuencia local", async () => {
    const user = userEvent.setup();
    renderAutomation();
    await user.click(screen.getByRole("button", { name: /Añadir paso/ }));
    expect(
      screen.getByRole("form", { name: "Crear estrategia" }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Guardar paso" }));
    expect(screen.getByText("Seguimiento preventivo")).toBeTruthy();
  });

  it("construye y conserva un flujo visual auditable", async () => {
    const user = userEvent.setup();
    renderAutomation();
    await user.click(screen.getByRole("button", { name: "Correo" }));
    await user.click(screen.getByRole("button", { name: "Añadir bloque" }));
    expect(screen.getByLabelText("Nombre del bloque 5")).toHaveProperty("value", "Correo");
    await user.click(screen.getByRole("button", { name: "Probar recorrido" }));
    expect(screen.getByText(/Simulación completada/u)).toBeTruthy();
    const workflowKey = Array.from(
      { length: window.localStorage.length },
      (_, index) => window.localStorage.key(index),
    ).find((key) => key?.endsWith(":visual-workflow"));
    expect(workflowKey).toBeTruthy();
    expect(window.localStorage.getItem(workflowKey!)).toContain('"kind":"email"');
  });
});
