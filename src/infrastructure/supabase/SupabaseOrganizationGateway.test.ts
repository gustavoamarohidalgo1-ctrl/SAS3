import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SupabaseOrganizationGateway } from "./SupabaseOrganizationGateway";

const ok = (data: unknown) => Promise.resolve({ data, error: null });

describe("SupabaseOrganizationGateway", () => {
  it("compone identidad, organización y paquete regional", async () => {
    const rows: Record<string, unknown> = {
      profiles: {
        id: "user-1",
        organization_id: "org-1",
        full_name: "Dueña Demo",
        role: "owner",
      },
      organizations: {
        id: "org-1",
        name: "Empresa Demo",
        currency: "PEN",
        country_code: "PE",
        timezone: "America/Lima",
        data_region: "south-america-west",
        retention_days: 2555,
      },
      country_packs: {
        tax_id_label: "RUC",
        default_locale: "es-PE",
        tax_provider: "tax-pe-v1",
      },
    };
    const from = vi.fn((table: string) => {
      const result = ok(rows[table]);
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.order = () =>
        table === "profiles"
          ? ok([
              { ...(rows.profiles as object), created_at: "2026-01-01T00:00:00Z" },
              { ...(rows.profiles as object), id: "user-2", created_at: "2026-01-01T00:00:00Z" },
              { ...(rows.profiles as object), id: "user-3", created_at: "2026-01-01T00:00:00Z" },
            ])
          : builder;
      builder.eq = () => builder;
      builder.single = () => result;
      return builder;
    });
    const gateway = new SupabaseOrganizationGateway({
      from,
      rpc: vi.fn((name: string) => Promise.resolve({
        data: name === "organization_capabilities_v1"
          ? ["dashboard", "portfolio", "settings"]
          : null,
        error: null,
      })),
    } as unknown as SupabaseClient);

    await expect(
      gateway.current({ id: "user-1", email: "owner@example.test" }),
    ).resolves.toMatchObject({
      user: {
        id: "user-1",
        organizationName: "Empresa Demo",
        role: "owner",
      },
      region: {
        countryCode: "PE",
        currency: "PEN",
        locale: "es-PE",
      },
      memberCount: 3,
      enabledCapabilities: ["dashboard", "portfolio", "settings"],
    });
  });

  it("rechaza una organización resuelta desde otro despliegue regional", async () => {
    const rows: Record<string, unknown> = {
      profiles: {
        id: "user-1",
        organization_id: "org-1",
        full_name: "Dueña Demo",
        role: "owner",
      },
      organizations: {
        id: "org-1",
        name: "Empresa México",
        currency: "MXN",
        country_code: "MX",
        timezone: "America/Mexico_City",
        data_region: "north-america",
        retention_days: 2555,
      },
      country_packs: {
        tax_id_label: "RFC",
        default_locale: "es-MX",
        tax_provider: "tax-mx-v1",
      },
    };
    const from = vi.fn((table: string) => {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.order = () =>
        table === "profiles"
          ? ok([{ ...(rows.profiles as object), created_at: "2026-01-01T00:00:00Z" }])
          : builder;
      builder.eq = () => builder;
      builder.single = () => ok(rows[table]);
      return builder;
    });
    const gateway = new SupabaseOrganizationGateway(
      {
        from,
        rpc: vi.fn((name: string) => Promise.resolve({
          data: name === "organization_capabilities_v1"
            ? ["dashboard", "settings"]
            : null,
          error: null,
        })),
      } as unknown as SupabaseClient,
      "south-america-west",
    );

    await expect(
      gateway.current({ id: "user-1", email: "owner@example.test" }),
    ).rejects.toThrow("no pertenece a la región");
  });
});
