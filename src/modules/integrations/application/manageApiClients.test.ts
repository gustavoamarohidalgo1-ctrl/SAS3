import { describe, expect, it, vi } from "vitest";
import type { ApiClientGateway } from "../../../domain/contracts/ApiClientGateway";
import {
  createApiClient,
  revokeApiClient,
  rotateApiClient,
} from "./manageApiClients";

function gateway(): ApiClientGateway {
  return {
    list: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue({
      id: "api-1",
      keyPrefix: "cc_live_123456789abc",
      apiKey: "secret",
      revealedAt: "2026-07-27T17:00:00.000Z",
    }),
    rotate: vi.fn(),
    revoke: vi.fn(),
  };
}

describe("gestión de clientes API", () => {
  it("normaliza y limita la creación antes de tocar infraestructura", async () => {
    const adapter = gateway();
    await createApiClient(
      adapter,
      {
        name: "  ERP regional  ",
        environment: "production",
        contactName: "  Ana Integraciones  ",
        contactEmail: " ANA@EXAMPLE.COM ",
        scopes: ["invoices:read", "invoices:read", "clients:read"],
        requestsPerMinute: 120,
        validityDays: 90,
      },
      new Date("2026-07-27T17:00:00.000Z"),
    );
    expect(adapter.create).toHaveBeenCalledWith({
      name: "ERP regional",
      environment: "production",
      contactName: "Ana Integraciones",
      contactEmail: "ana@example.com",
      scopes: ["invoices:read", "clients:read"],
      requestsPerMinute: 120,
      expiresAt: "2026-10-25T17:00:00.000Z",
    });
  });

  it("rechaza cuota y scopes inseguros", () => {
    const adapter = gateway();
    expect(() =>
      createApiClient(
        adapter,
        {
          name: "ERP",
          environment: "sandbox",
          contactName: "API Owner",
          contactEmail: "owner@example.com",
          scopes: [],
          requestsPerMinute: 5,
          validityDays: 500,
        },
        new Date(),
      ),
    ).toThrow("scope");
    expect(adapter.create).not.toHaveBeenCalled();
  });

  it("no rota una clave inactiva y hace revocación idempotente", async () => {
    const adapter = gateway();
    expect(() =>
      rotateApiClient(
        adapter,
        {
          id: "api-1",
          revokedAt: "2026-07-01T00:00:00.000Z",
          expiresAt: "2026-12-01T00:00:00.000Z",
        },
        new Date("2026-07-27T00:00:00.000Z"),
      ),
    ).toThrow("activa");
    await revokeApiClient(adapter, {
      id: "api-1",
      revokedAt: "2026-07-01T00:00:00.000Z",
    });
    expect(adapter.revoke).not.toHaveBeenCalled();
  });
});
