import { describe, expect, it, vi } from "vitest";
import {
  createCredentialBrokerResolver,
} from "./provider-credential-broker";
import type { ExternalProviderTransport } from "./external-provider-runtime";

const now = new Date("2026-07-27T12:00:00.000Z");

function response(
  token = "provider-secret-v1",
  overrides: Record<string, unknown> = {},
) {
  return Response.json({
    credential: {
      providerKey: "bank-open-finance-v1",
      baseUrl: "https://bank.example",
      token,
      credentialVersion: "version-1",
      expiresAt: "2026-07-27T13:00:00.000Z",
      dataRegion: "south-america-west",
      ...overrides,
    },
  });
}

function resolver(fetch: ExternalProviderTransport) {
  return createCredentialBrokerResolver({
    endpoint: "https://secrets.example/v1/provider-credentials:resolve",
    brokerToken: "broker-workload-token",
    dataRegion: "south-america-west",
    integrationKind: "bank",
    fetch,
    now: () => now,
  });
}

describe("provider credential broker", () => {
  it("resuelve por organización, capacidad y región sin cachear el secreto", async () => {
    const fetch = vi.fn<ExternalProviderTransport>()
      .mockResolvedValueOnce(response("provider-secret-v1"))
      .mockResolvedValueOnce(response("provider-secret-v2", {
        credentialVersion: "version-2",
      }));
    const resolve = resolver(fetch);

    await expect(resolve("organization-1")).resolves.toMatchObject({
      token: "provider-secret-v1",
      credentialVersion: "version-1",
      dataRegion: "south-america-west",
    });
    await expect(resolve("organization-1")).resolves.toMatchObject({
      token: "provider-secret-v2",
      credentialVersion: "version-2",
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({
      organizationId: "organization-1",
      integrationKind: "bank",
      dataRegion: "south-america-west",
    });
    expect(fetch.mock.calls[0][1]).toMatchObject({
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: "Bearer broker-workload-token",
        Accept: "application/json",
        "Content-Type": "application/json",
      },
    });
  });

  it("rechaza región cruzada y vencimiento próximo", async () => {
    const wrongRegion = vi.fn<ExternalProviderTransport>().mockResolvedValue(
      response("provider-secret-v1", { dataRegion: "north-america" }),
    );
    await expect(resolver(wrongRegion)("organization-1")).rejects.toMatchObject({
      code: "invalid_credential",
      retriable: false,
    });

    const expiring = vi.fn<ExternalProviderTransport>().mockResolvedValue(
      response("provider-secret-v1", {
        expiresAt: "2026-07-27T12:00:20.000Z",
      }),
    );
    await expect(resolver(expiring)("organization-1")).rejects.toMatchObject({
      code: "invalid_credential",
      retriable: false,
    });
  });

  it.each([
    [401, "invalid_credential", false],
    [404, "invalid_credential", false],
    [429, "provider_unavailable", true],
    [503, "provider_unavailable", true],
  ])(
    "clasifica respuesta %i como %s",
    async (status, code, retriable) => {
      const fetch = vi.fn<ExternalProviderTransport>().mockResolvedValue(
        new Response("private broker detail", { status }),
      );
      await expect(resolver(fetch)("organization-1")).rejects.toMatchObject({
        code,
        retriable,
        status,
      });
    },
  );

  it("rechaza respuestas excesivas sin revelar su contenido", async () => {
    const fetch = vi.fn<ExternalProviderTransport>().mockResolvedValue(
      Response.json({ secret: "x".repeat(40_000) }),
    );
    await expect(resolver(fetch)("organization-1")).rejects.toMatchObject({
      code: "response_too_large",
      retriable: false,
      message: "La respuesta de credenciales supera el límite permitido.",
    });
  });
});
