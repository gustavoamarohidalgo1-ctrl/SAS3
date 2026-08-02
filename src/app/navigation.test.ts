import { describe, expect, it } from "vitest";
import {
  navigation,
  navigationForPath,
  navigationForView,
  navigationForCapabilities,
  selectEnabledNavigation,
} from "./navigation";

describe("configuración de navegación", () => {
  it("mantiene rutas e identificadores únicos", () => {
    expect(new Set(navigation.map((item) => item.path)).size).toBe(navigation.length);
    expect(new Set(navigation.map((item) => item.id)).size).toBe(navigation.length);
  });

  it("resuelve rutas y vistas desde una fuente única", () => {
    expect(navigationForPath("/cartera").id).toBe("portfolio");
    expect(navigationForView("vision").path).toBe("/meta-2031");
  });

  it("permite limitar el piloto y conserva siempre la configuración", () => {
    expect(
      selectEnabledNavigation(navigation, "dashboard, portfolio").map(
        (item) => item.id,
      ),
    ).toEqual(["dashboard", "portfolio", "settings"]);
    expect(selectEnabledNavigation(navigation, "")).toBe(navigation);
    expect(() =>
      selectEnabledNavigation(navigation, "dashboard,unknown"),
    ).toThrow("capacidades desconocidas");
  });

  it("intersecta el build con flags autoritativos y falla cerrado", () => {
    const items = navigationForCapabilities(["portfolio", "analytics"]);
    expect(items.map((item) => item.id)).toEqual([
      "portfolio",
      "analytics",
      "settings",
    ]);
    expect(navigationForPath("/mensajes", items).id).toBe("portfolio");
    expect(navigationForCapabilities([]).map((item) => item.id))
      .toEqual(["settings"]);
  });
});
