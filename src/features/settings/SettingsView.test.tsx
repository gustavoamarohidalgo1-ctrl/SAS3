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
import type { SettingsSection } from "./settingsNavigation";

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

function SettingsHarness({
  onReset,
  section,
  onSectionChange,
}: {
  onReset: () => Promise<void>;
  section: SettingsSection;
  onSectionChange: (section: SettingsSection) => void;
}) {
  useCobraClaro();
  return (
    <SettingsView
      section={section}
      onSectionChange={onSectionChange}
      onReset={onReset}
      onOpenVision={noop}
    />
  );
}

function renderSettings(
  onReset: () => Promise<void> = async () => undefined,
  section: SettingsSection = "general",
  onSectionChange: (section: SettingsSection) => void = noop,
) {
  return render(
    <LocalCobraClaroProvider repository={new MemoryRepository()}>
      <SettingsHarness
        onReset={onReset}
        section={section}
        onSectionChange={onSectionChange}
      />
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

  it("renderiza la configuración general con el provider local", async () => {
    renderSettings();
    expect(await screen.findByRole("heading", { name: "Empresa" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Región y privacidad" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Integración tributaria" }),
    ).toBeTruthy();
  });

  it("muestra plan, apariencia y restablecimiento en la sección general", async () => {
    renderSettings();
    expect(
      await screen.findByRole("heading", { name: "Plan Crecimiento" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Apariencia" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Restablecer piloto" }),
    ).toBeTruthy();
  });

  it("restablece los datos del piloto tras confirmar", async () => {
    const user = userEvent.setup();
    const onReset = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderSettings(onReset);
    await user.click(
      await screen.findByRole("button", { name: "Restablecer datos" }),
    );
    await waitFor(() => expect(onReset).toHaveBeenCalledTimes(1));
  });

  it("expone secciones navegables y comunica el cambio de ruta", async () => {
    const user = userEvent.setup();
    const onSectionChange = vi.fn();
    renderSettings(async () => undefined, "general", onSectionChange);

    const nav = screen.getByRole("navigation", {
      name: "Secciones de configuración",
    });
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe("General");
    await user.click(screen.getByRole("button", { name: "Privacidad" }));
    expect(onSectionChange).toHaveBeenCalledWith("privacy");
  });

  it("carga por separado equipo, seguridad y privacidad", async () => {
    const { rerender } = render(
      <LocalCobraClaroProvider repository={new MemoryRepository()}>
        <SettingsHarness onReset={async () => undefined} section="team" onSectionChange={noop} />
      </LocalCobraClaroProvider>,
    );
    expect(await screen.findByRole("heading", { name: "Equipo y permisos" })).toBeTruthy();

    rerender(
      <LocalCobraClaroProvider repository={new MemoryRepository()}>
        <SettingsHarness onReset={async () => undefined} section="security" onSectionChange={noop} />
      </LocalCobraClaroProvider>,
    );
    expect(await screen.findByRole("heading", { name: "Autenticación reforzada" })).toBeTruthy();

    rerender(
      <LocalCobraClaroProvider repository={new MemoryRepository()}>
        <SettingsHarness onReset={async () => undefined} section="privacy" onSectionChange={noop} />
      </LocalCobraClaroProvider>,
    );
    expect(await screen.findByRole("heading", { name: "Derechos del titular" })).toBeTruthy();
  });
});
