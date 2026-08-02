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
    expect(result.pageMetadata.path).toBe("/resumen");
  });

  it("conserva la configuración como último refugio sin capacidades", () => {
    const result = resolveWorkspaceNavigation([], "/cartera", vi.fn());

    expect(result.items.map((item) => item.id)).toEqual(["settings"]);
    expect(result.view).toBe("settings");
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
});
