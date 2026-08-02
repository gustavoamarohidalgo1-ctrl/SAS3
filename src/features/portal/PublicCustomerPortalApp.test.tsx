// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicCustomerPortalApp } from "./PublicCustomerPortalApp";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  history.replaceState(null, "", "/pago");
});

beforeEach(() => {
  window.sessionStorage.clear();
  history.replaceState(null, "", "/pago");
});

describe("PublicCustomerPortalApp", () => {
  it("muestra el estado de enlace inválido cuando no hay token ni sesión", async () => {
    render(<PublicCustomerPortalApp />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Enlace no disponible");
    expect(alert.textContent).toContain("El enlace es obligatorio.");
  });

  it("renderiza el estado de cuenta con una sesión de portal existente", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "https://supabase.test");
    window.sessionStorage.setItem("cobraclaro:portal-session", "session-1");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        client: { name: "Comercial San Martín" },
        currency: "PEN",
        expiresAt: "2026-08-08T12:00:00Z",
        paymentsEnabled: false,
        invoices: [
          {
            id: "inv-001",
            number: "F001-00842",
            issuedAt: "2026-07-04",
            dueAt: "2026-08-03",
            outstandingAmount: 8420,
            currency: "PEN",
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<PublicCustomerPortalApp />);

    expect(await screen.findByText("Estado de cuenta de")).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Comercial San Martín" }),
    ).toBeTruthy();
    expect(screen.getByText("F001-00842")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Pago en línea aún no habilitado" }),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "https://supabase.test/functions/v1/customer-portal/statement",
      { headers: { Authorization: "Portal session-1" } },
    );
  });
});
