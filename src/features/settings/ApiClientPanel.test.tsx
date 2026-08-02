import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientPanel } from "./ApiClientPanel";

const mocked = vi.hoisted(() => ({
  store: { current: {} as Record<string, unknown> },
}));

vi.mock("../../application/providers/CobraClaroSlices", () => ({
  useCobraClaroSession: () => mocked.store.current,
  useCobraClaroPortfolio: () => mocked.store.current,
  useCobraClaroOperations: () => mocked.store.current,
}));

function store(
  runtime: "local" | "supabase",
  role: "owner" | "admin" | "collector" | "sales",
) {
  mocked.store.current = {
    runtime,
    user: {
      id: "user-1",
      name: "User",
      email: "user@example.com",
      organizationName: "Organization",
      role,
    },
    loadApiClients: vi.fn().mockResolvedValue([]),
    createApiClient: vi.fn(),
    rotateApiClient: vi.fn(),
    revokeApiClient: vi.fn(),
  };
}

describe("ApiClientPanel", () => {
  beforeEach(() => {
    store("supabase", "owner");
  });

  it("ofrece autoservicio al administrador autoritativo", () => {
    const html = renderToStaticMarkup(<ApiClientPanel />);
    expect(html).toContain("Integraciones API");
    expect(html).toContain("Nueva credencial");
    expect(html).toContain("alcance mínimo");
  });

  it("no fabrica credenciales dentro del runtime local", () => {
    store("local", "owner");
    const html = renderToStaticMarkup(<ApiClientPanel />);
    expect(html).toContain("Runtime local");
    expect(html).not.toContain("Nueva credencial");
  });

  it("oculta el inventario a un rol no autorizado", () => {
    store("supabase", "collector");
    expect(renderToStaticMarkup(<ApiClientPanel />)).toBe("");
  });
});
