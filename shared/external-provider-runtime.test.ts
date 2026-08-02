import { describe, expect, it, vi } from "vitest";
import {
  ExternalProviderError,
  createExternalProviderFetcher,
  type ExternalProviderTransport,
} from "./external-provider-runtime";

const job = {
  organization_id: "organization-1",
  provider_key: "bank-test-v1",
  currency: "PEN",
  date_from: "2026-07-01",
  date_to: "2026-07-27",
};

const credential = {
  providerKey: "bank-test-v1",
  baseUrl: "https://provider.example/",
  token: "secret-token",
};

function runtime(fetch: ExternalProviderTransport, overrides = {}) {
  return createExternalProviderFetcher({
    providerLabel: "bancario",
    adapters: {
      "bank-test-v1": {
        path: "/v1/movements",
        normalize: (payload: unknown, currency: string) => [{
          payload,
          currency,
        }],
      },
    },
    resolveCredential: () => credential,
    fetch,
    ...overrides,
  });
}

describe("external provider runtime", () => {
  it("inyecta proveedor y normaliza sin filtrar el token", async () => {
    const fetch = vi.fn<ExternalProviderTransport>().mockResolvedValue(
      Response.json({ movements: [] }),
    );
    await expect(runtime(fetch)(job)).resolves.toEqual([
      { payload: { movements: [] }, currency: "PEN" },
    ]);
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe(
      "https://provider.example/v1/movements?from=2026-07-01&to=2026-07-27",
    );
    expect(init).toMatchObject({
      redirect: "error",
      headers: {
        Authorization: "Bearer secret-token",
        Accept: "application/json",
      },
    });
  });

  it("rechaza credenciales cruzadas y URLs inseguras antes de usar la red", async () => {
    const fetch = vi.fn<ExternalProviderTransport>();
    await expect(runtime(fetch, {
      resolveCredential: () => ({
        ...credential,
        providerKey: "bank-other-v1",
      }),
    })(job)).rejects.toMatchObject({
      code: "invalid_credential",
      retriable: false,
    });
    await expect(runtime(fetch, {
      resolveCredential: () => ({
        ...credential,
        baseUrl: "http://internal.example/",
      }),
    })(job)).rejects.toMatchObject({
      code: "invalid_credential",
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("impide que la ruta del adaptador cambie el origen autorizado", async () => {
    const fetch = vi.fn<ExternalProviderTransport>();
    await expect(runtime(fetch, {
      adapters: {
        "bank-test-v1": {
          path: "//attacker.example/collect",
          normalize: () => [],
        },
      },
    })(job)).rejects.toMatchObject({
      code: "unsupported_provider",
      retriable: false,
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [408, true],
    [429, true],
    [503, true],
    [401, false],
    [422, false],
  ])("clasifica HTTP %i con retriable=%s", async (status, retriable) => {
    const fetch = vi.fn<ExternalProviderTransport>().mockResolvedValue(
      new Response("provider details", { status }),
    );
    await expect(runtime(fetch)(job)).rejects.toMatchObject({
      code: "provider_rejected",
      status,
      retriable,
      message: `El gateway bancario respondió ${status}.`,
    });
  });

  it("limita la respuesta aun si el servidor omite Content-Length", async () => {
    const fetch = vi.fn<ExternalProviderTransport>().mockResolvedValue(
      new Response(JSON.stringify({ value: "x".repeat(2_000) })),
    );
    await expect(runtime(fetch, {
      maximumResponseBytes: 1_024,
    })(job)).rejects.toMatchObject({
      code: "response_too_large",
      retriable: false,
    });
  });

  it("convierte red y contrato inválido en errores públicos tipados", async () => {
    const unavailable = vi.fn<ExternalProviderTransport>().mockRejectedValue(
      new Error("secret-token at private host"),
    );
    const malformed = vi.fn<ExternalProviderTransport>().mockResolvedValue(
      new Response("not-json"),
    );
    await expect(runtime(unavailable)(job)).rejects.toEqual(
      expect.objectContaining<ExternalProviderError>({
        code: "provider_unavailable",
        retriable: true,
        message: "No se pudo contactar el gateway bancario.",
      }),
    );
    await expect(runtime(malformed)(job)).rejects.toMatchObject({
      code: "invalid_response",
      retriable: false,
      message: "El gateway bancario no devolvió JSON válido.",
    });
  });
});
