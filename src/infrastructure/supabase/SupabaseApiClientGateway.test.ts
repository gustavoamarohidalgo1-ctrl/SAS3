import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SupabaseApiClientGateway } from "./SupabaseApiClientGateway";

describe("SupabaseApiClientGateway", () => {
  it("mapea solo metadatos públicos del inventario", async () => {
    const order = vi.fn().mockResolvedValue({
      data: [
        {
          id: "api-1",
          name: "ERP",
          environment: "production",
          contact_name: "Ana Integraciones",
          contact_email: "ana@example.com",
          key_prefix: "cc_live_123456789abc",
          scopes: ["invoices:read"],
          requests_per_minute: 120,
          expires_at: "2026-10-01T00:00:00Z",
          revoked_at: null,
          last_used_at: null,
          created_at: "2026-07-27T00:00:00Z",
          updated_at: "2026-07-27T00:00:00Z",
        },
      ],
      error: null,
    });
    const select = vi.fn().mockReturnValue({ order });
    const from = vi.fn().mockReturnValue({ select });
    const adapter = new SupabaseApiClientGateway({
      from,
    } as unknown as SupabaseClient);

    await expect(adapter.list()).resolves.toEqual([
      {
        id: "api-1",
        name: "ERP",
        environment: "production",
        contactName: "Ana Integraciones",
        contactEmail: "ana@example.com",
        keyPrefix: "cc_live_123456789abc",
        scopes: ["invoices:read"],
        requestsPerMinute: 120,
        expiresAt: "2026-10-01T00:00:00Z",
        createdAt: "2026-07-27T00:00:00Z",
        updatedAt: "2026-07-27T00:00:00Z",
      },
    ]);
    expect(from).toHaveBeenCalledWith("api_clients");
    expect(select.mock.calls[0][0]).not.toMatch(/secret|api_key/u);
  });

  it("usa RPCs y devuelve el secreto efímero de creación/rotación", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          id: "api-1",
          keyPrefix: "cc_live_123456789abc",
          apiKey: "cc_live_secret",
          createdAt: "2026-07-27T00:00:00Z",
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: "api-1",
          keyPrefix: "cc_live_abcdef123456",
          apiKey: "cc_live_rotated",
          rotatedAt: "2026-07-28T00:00:00Z",
        },
        error: null,
      })
      .mockResolvedValueOnce({ data: {}, error: null });
    const adapter = new SupabaseApiClientGateway({
      rpc,
    } as unknown as SupabaseClient);

    await expect(
      adapter.create({
        name: "ERP",
        environment: "production",
        contactName: "Ana Integraciones",
        contactEmail: "ana@example.com",
        scopes: ["invoices:read"],
        requestsPerMinute: 120,
        expiresAt: "2026-10-01T00:00:00Z",
      }),
    ).resolves.toMatchObject({
      id: "api-1",
      apiKey: "cc_live_secret",
    });
    await expect(adapter.rotate("api-1")).resolves.toMatchObject({
      keyPrefix: "cc_live_abcdef123456",
      apiKey: "cc_live_rotated",
    });
    await adapter.revoke("api-1");

    expect(rpc).toHaveBeenNthCalledWith(1, "create_api_client", {
      client_name: "ERP",
      requested_environment: "production",
      requested_contact_name: "Ana Integraciones",
      requested_contact_email: "ana@example.com",
      requested_scopes: ["invoices:read"],
      requested_requests_per_minute: 120,
      requested_expires_at: "2026-10-01T00:00:00Z",
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "rotate_api_client", {
      requested_api_client_id: "api-1",
    });
    expect(rpc).toHaveBeenNthCalledWith(3, "revoke_api_client", {
      requested_api_client_id: "api-1",
    });
  });
});
