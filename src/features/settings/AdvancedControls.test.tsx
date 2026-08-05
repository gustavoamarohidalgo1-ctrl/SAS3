// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExperienceControlCenter } from "./ExperienceControlCenter";
import { InstallAppControl } from "./InstallAppControl";
import { SecurityControlCenter } from "./SecurityControlCenter";
import { ShortcutPreferences } from "./ShortcutPreferences";

const slices = vi.hoisted(() => ({
  refreshWorkspace: vi.fn().mockResolvedValue(undefined),
  configurePreferences: vi.fn().mockResolvedValue(undefined),
  runtime: "supabase" as "local" | "supabase",
}));

vi.mock("../../application/providers/CobraClaroSlices", () => ({
  useCobraClaroPortfolio: () => ({ outbox: [{ id: "queued" }] }),
  useCobraClaroOperations: () => ({
    refreshWorkspace: slices.refreshWorkspace,
    configureNotificationPreferences: slices.configurePreferences,
    administrativeAudit: [{
      id: "audit-1", action: "payment.registered", actorName: "Ana",
      entityType: "payment", entityId: "pay-1", createdAt: "2026-08-02T10:00:00Z",
    }],
  }),
  useCobraClaroSession: () => ({
    runtime: slices.runtime,
    user: { name: "Ana", role: "owner" },
    region: {
      currency: "PEN", locale: "es-PE", retentionDays: 365,
      dataRegion: "south-america-west", timezone: "America/Lima",
    },
  }),
}));

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key); },
    setItem: (key, value) => { values.set(key, value); },
  };
}

beforeEach(() => {
  Object.defineProperty(window, "localStorage", { configurable: true, value: memoryStorage() });
  slices.refreshWorkspace.mockClear();
  slices.configurePreferences.mockClear();
  slices.runtime = "supabase";
  vi.stubGlobal("crypto", { randomUUID: vi.fn(() => "role-id") });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("data-contrast");
  document.documentElement.removeAttribute("data-motion");
  document.documentElement.style.fontSize = "";
});

describe("controles avanzados de experiencia y seguridad", () => {
  it("persiste alertas, accesibilidad, sincronización y lanza el recorrido", async () => {
    const user = userEvent.setup();
    const tourListener = vi.fn();
    window.addEventListener("cobraclaro:start-tour", tourListener);
    render(<ExperienceControlCenter />);

    await user.click(screen.getByText("Facturas vencidas").closest("label")!.querySelector("input")!);
    await user.click(screen.getByText("Contraste reforzado").closest("label")!.querySelector("input")!);
    await user.click(screen.getByText("Reducir movimiento").closest("label")!.querySelector("input")!);
    fireEvent.change(screen.getByRole("slider", { name: "Tamaño del texto" }), { target: { value: "115" } });
    await waitFor(() => expect(document.documentElement.dataset.contrast).toBe("high"));
    expect(document.documentElement.dataset.motion).toBe("reduced");
    expect(document.documentElement.style.fontSize).toBe("115%");

    await user.click(screen.getByRole("button", { name: "Sincronizar ahora" }));
    await waitFor(() => expect(slices.refreshWorkspace).toHaveBeenCalledOnce());
    expect(await screen.findByText("Workspace sincronizado correctamente.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Guardar preferencias en servidor" }));
    await waitFor(() => expect(slices.configurePreferences).toHaveBeenCalledWith(
      ["in_app", "email"], expect.any(Array), "20:00", "08:00", "America/Lima"));
    await user.click(screen.getByRole("button", { name: "Iniciar recorrido para mi rol" }));
    expect(tourListener).toHaveBeenCalled();
    expect(window.localStorage.getItem("cobraclaro:experience-preferences")).toContain('"fontScale":115');
    window.removeEventListener("cobraclaro:start-tour", tourListener);
  });

  it("solicita permiso de notificaciones y explica navegadores incompatibles", async () => {
    const user = userEvent.setup();
    const requestPermission = vi.fn().mockResolvedValue("granted");
    vi.stubGlobal("Notification", { requestPermission });
    render(<ExperienceControlCenter />);
    await user.click(screen.getByRole("button", { name: "Activar notificaciones push" }));
    expect(requestPermission).toHaveBeenCalledOnce();
    expect(await screen.findByText("Notificaciones habilitadas en este dispositivo.")).toBeTruthy();
  });

  it("administra la política, las plantillas y muestra la auditoría", async () => {
    slices.runtime = "local";
    const user = userEvent.setup();
    render(<SecurityControlCenter />);
    expect(screen.getByText("payment.registered")).toBeTruthy();
    const threshold = screen.getByRole("spinbutton");
    await user.clear(threshold);
    await user.type(threshold, "25000");
    await user.type(screen.getByPlaceholderText("Ej. Supervisor regional"), "Supervisor regional");
    await user.click(screen.getByText("Enviar mensajes").closest("label")!.querySelector("input")!);
    await user.click(screen.getByRole("button", { name: "Guardar plantilla" }));
    expect(screen.getByText("Supervisor regional")).toBeTruthy();
    expect(window.localStorage.getItem("cobraclaro:role-templates")).toContain("message:send");
    await user.click(screen.getByRole("button", { name: "Eliminar plantilla Supervisor regional" }));
    expect(screen.queryByText("Supervisor regional")).toBeNull();
  });

  it("no presenta borradores locales como controles productivos", () => {
    render(<SecurityControlCenter />);
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.getByText(/los borradores locales se ocultan en producción/u)).toBeTruthy();
  });

  it("personaliza atajos operativos", async () => {
    const user = userEvent.setup();
    render(<ShortcutPreferences />);
    const shortcut = screen.getByRole("textbox", { name: "Atajo para Abrir Agenda" });
    await user.clear(shortcut);
    await user.type(shortcut, "G");
    expect(window.localStorage.getItem("cobraclaro:shortcuts")).toContain('"operations":"g"');

  });

  it("captura e instala la PWA cuando el navegador ofrece el evento", async () => {
    const user = userEvent.setup();
    const prompt = vi.fn().mockResolvedValue(undefined);
    render(<InstallAppControl />);
    const installEvent = new Event("beforeinstallprompt") as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: "accepted" }>;
    };
    installEvent.prompt = prompt;
    installEvent.userChoice = Promise.resolve({ outcome: "accepted" });
    fireEvent(window, installEvent);
    await user.click(screen.getByRole("button", { name: "Instalar" }));
    await waitFor(() => expect(prompt).toHaveBeenCalledOnce());
    expect((screen.getByRole("button", { name: "Instalada" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
