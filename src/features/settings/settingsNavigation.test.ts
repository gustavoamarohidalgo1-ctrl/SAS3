import { describe, expect, it } from "vitest";
import {
  settingsPathForSection,
  settingsSectionForPath,
} from "./settingsNavigation";

describe("settings navigation", () => {
  it("mantiene compatibilidad con la ruta raíz y resuelve rutas canónicas", () => {
    expect(settingsSectionForPath("/configuracion")).toBe("general");
    expect(settingsSectionForPath("/configuracion/equipo")).toBe("team");
    expect(settingsSectionForPath("/configuracion/seguridad")).toBe("security");
    expect(settingsSectionForPath("/configuracion/privacidad")).toBe("privacy");
  });

  it("rechaza subrutas desconocidas y genera rutas seguras", () => {
    expect(settingsSectionForPath("/configuracion/desconocida")).toBeUndefined();
    expect(settingsPathForSection("privacy")).toBe("/configuracion/privacidad");
  });
});
