import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyTheme,
  loadTheme,
  resolveTheme,
  themeStorageKey,
} from "./theme";

describe("theme", () => {
  const values = new Map<string, string>();
  const dataset: Record<string, string> = {};
  beforeEach(() => {
    values.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
    vi.stubGlobal("document", { documentElement: { dataset } });
    vi.stubGlobal("window", {
      matchMedia: vi.fn().mockReturnValue({ matches: false }),
    });
  });

  it("carga únicamente preferencias soportadas", () => {
    expect(loadTheme()).toBe("system");
    localStorage.setItem(themeStorageKey, "dark");
    expect(loadTheme()).toBe("dark");
    localStorage.setItem(themeStorageKey, "unexpected");
    expect(loadTheme()).toBe("system");
  });

  it("aplica temas explícitos y la preferencia del sistema", () => {
    vi.mocked(window.matchMedia).mockReturnValue({
      matches: true,
    } as MediaQueryList);
    applyTheme("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    applyTheme("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    applyTheme("system");
    expect(document.documentElement.dataset.theme).toBe("dark");
    vi.mocked(window.matchMedia).mockReturnValue({
      matches: false,
    } as MediaQueryList);
    applyTheme("system");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(resolveTheme("system")).toBe("light");
  });
});
