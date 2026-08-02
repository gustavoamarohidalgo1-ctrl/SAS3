// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import { LocalCobraClaroProvider } from "../../application/providers/LocalCobraClaroProvider";
import { useCobraClaro } from "../../application/providers/CobraClaroContext";
import { SettingsView } from "./SettingsView";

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

const noop = () => undefined;

function SettingsHarness({ onReset }: { onReset: () => Promise<void> }) {
  useCobraClaro();
  return <SettingsView onReset={onReset} onOpenVision={noop} />;
}

function renderSettings(onReset: () => Promise<void> = async () => undefined) {
  return render(
    <LocalCobraClaroProvider repository={new MemoryRepository()}>
      <SettingsHarness onReset={onReset} />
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

describe("SettingsView", () => {
  beforeEach(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: new MemoryStorage(),
    });
    // jsdom no implementa matchMedia y ThemePanel lo consulta al montar.
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: noop,
      removeEventListener: noop,
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renderiza las tarjetas principales con el provider local sin explotar", () => {
    renderSettings();
    expect(screen.getByRole("heading", { name: "Empresa" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Región y privacidad" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Integración tributaria" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Equipo y permisos" }),
    ).toBeTruthy();
  });

  it("muestra el plan, los paneles locales y el restablecimiento del piloto", () => {
    renderSettings();
    expect(
      screen.getByRole("heading", { name: "Plan Crecimiento" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Apariencia" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Autenticación reforzada" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Restablecer piloto" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: /miembros/ })).toBeTruthy();
  });

  it("restablece los datos del piloto tras confirmar", async () => {
    const user = userEvent.setup();
    const onReset = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderSettings(onReset);
    await user.click(
      screen.getByRole("button", { name: "Restablecer datos" }),
    );
    await waitFor(() => expect(onReset).toHaveBeenCalledTimes(1));
  });
});
