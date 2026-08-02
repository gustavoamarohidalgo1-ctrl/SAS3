import { describe, expect, it } from "vitest";
import {
  cacheNameForRelease,
  cacheStrategyFor,
} from "../public/sw-cache-policy.js";

const origin = "https://app.cobraclaro.test";

function request(path, overrides = {}) {
  return {
    method: "GET",
    mode: "cors",
    url: new URL(path, origin).href,
    ...overrides,
  };
}

describe("política de caché del service worker", () => {
  it("aísla y limita el caché por release", () => {
    expect(cacheNameForRelease("release-2031.4")).toBe(
      "cobraclaro-shell-release-2031.4",
    );
    expect(cacheNameForRelease("../../private")).toBe(
      "cobraclaro-shell-unversioned",
    );
  });

  it("cachea solamente assets públicos con hash y shell explícito", () => {
    expect(cacheStrategyFor(request("/assets/app-abc.js"), origin)).toBe(
      "immutable",
    );
    expect(cacheStrategyFor(request("/manifest.webmanifest"), origin)).toBe(
      "revalidate",
    );
    expect(cacheStrategyFor(request("/icon.svg"), origin)).toBe("revalidate");
  });

  it("usa el shell como fallback de navegación sin cachear datos", () => {
    expect(
      cacheStrategyFor(request("/cartera", { mode: "navigate" }), origin),
    ).toBe("navigation");
    expect(cacheStrategyFor(request("/api/invoices"), origin)).toBe("bypass");
    expect(
      cacheStrategyFor(request("/functions/v1/read-api-v1"), origin),
    ).toBe("bypass");
  });

  it("nunca intercepta mutaciones ni solicitudes cross-origin", () => {
    expect(
      cacheStrategyFor(request("/assets/app.js", { method: "POST" }), origin),
    ).toBe("bypass");
    expect(
      cacheStrategyFor(
        {
          method: "GET",
          mode: "cors",
          url: "https://tenant.supabase.co/rest/v1/invoices",
        },
        origin,
      ),
    ).toBe("bypass");
  });
});
