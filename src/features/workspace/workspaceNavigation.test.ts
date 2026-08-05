import { describe, expect, it, vi } from "vitest";
import { resolveWorkspaceNavigation } from "./workspaceNavigation";

describe("resolveWorkspaceNavigation", () => {
  it("cae cerrado a la primera capacidad permitida", () => {
    const result = resolveWorkspaceNavigation(
      ["dashboard", "settings"],
      "/cartera",
      vi.fn(),
    );

    expect(result.items.map((item) => item.id)).toEqual([
      "dashboard",
      "settings",
    ]);
    expect(result.view).toBe("dashboard");
    expect(result.routeStatus).toBe("disabled");
    expect(result.pageMetadata.path).toBe("/resumen");
  });

  it("conserva la configuración como último refugio sin capacidades", () => {
    const result = resolveWorkspaceNavigation([], "/cartera", vi.fn());

    expect(result.items.map((item) => item.id)).toEqual(["settings"]);
    expect(result.view).toBe("settings");
    expect(result.routeStatus).toBe("disabled");
  });

  it("navega a la ruta autoritativa de cada capacidad permitida", () => {
    const navigate = vi.fn();
    const result = resolveWorkspaceNavigation(
      ["portfolio"],
      "/cartera",
      navigate,
    );

    result.setView("portfolio");

    expect(navigate).toHaveBeenCalledWith("/cartera");
  });

  it("distingue una ruta desconocida de una capacidad deshabilitada", () => {
    const result = resolveWorkspaceNavigation(
      ["dashboard"],
      "/no-existe",
      vi.fn(),
    );

    expect(result.routeStatus).toBe("not-found");
    expect(result.view).toBe("dashboard");
  });

  it("resuelve y navega las subrutas de configuración", () => {
    const navigate = vi.fn();
    const result = resolveWorkspaceNavigation(
      ["dashboard"],
      "/configuracion/privacidad",
      navigate,
    );

    expect(result.routeStatus).toBe("matched");
    expect(result.view).toBe("settings");
    expect(result.settingsSection).toBe("privacy");
    result.setSettingsSection("security");
    expect(navigate).toHaveBeenCalledWith("/configuracion/seguridad");
  });

  it("no acepta subrutas de configuración inventadas", () => {
    const result = resolveWorkspaceNavigation(
      ["dashboard"],
      "/configuracion/desconocida",
      vi.fn(),
    );
    expect(result.routeStatus).toBe("not-found");
  });
});
