import { describe, expect, it, vi } from "vitest";
import {
  CobraClaroApiError,
  CobraClaroClient,
  type FetchTransport,
} from "./index";

const apiKey = `cc_live_0123456789ab_${"a".repeat(64)}`;

const envelope = (data: unknown, status = 200) =>
  new Response(
    JSON.stringify({
      apiVersion: "2026-07-27",
      requestId: "request-1",
      data,
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );

describe("CobraClaro client SDK: autenticación con API key", () => {
  it("lee con solo API key y la envía como credencial bearer", async () => {
    const fetch = vi.fn<FetchTransport>().mockResolvedValue(
      envelope({ currency: "PEN", portfolio: 100 }),
    );
    const sdk = new CobraClaroClient({
      functionsBaseUrl: "https://project.supabase.co/functions/v1",
      apiKey,
      fetch,
    });

    await expect(sdk.portfolio()).resolves.toMatchObject({
      data: { portfolio: 100 },
    });
    expect(fetch.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: `Bearer ${apiKey}`,
    });
  });

  it("pagina lecturas con API key sin exigir sesión", async () => {
    const fetch = vi.fn<FetchTransport>().mockResolvedValue(
      envelope({ items: [], hasMore: false, nextCursor: null }),
    );
    const sdk = new CobraClaroClient({
      functionsBaseUrl: "https://project.supabase.co/functions/v1",
      apiKey,
      fetch,
    });

    await sdk.invoices({ status: "overdue", pageSize: 10 });
    expect(fetch.mock.calls[0][0]).toBe(
      "https://project.supabase.co/functions/v1/read-api-v1/invoices" +
        "?status=overdue&pageSize=10",
    );
    expect(fetch.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: `Bearer ${apiKey}`,
    });
  });

  it("exige JWT para comandos aunque exista una API key", async () => {
    const fetch = vi.fn<FetchTransport>();
    const sdk = new CobraClaroClient({
      functionsBaseUrl: "https://project.supabase.co/functions/v1",
      apiKey,
      fetch,
    });

    await expect(
      sdk.registerPayment(
        {
          invoiceId: "invoice-1",
          amount: 1,
          currency: "PEN",
          method: "cash",
        },
        { idempotencyKey: "payment-command-001" },
      ),
    ).rejects.toEqual(
      expect.objectContaining<CobraClaroApiError>({
        status: 401,
        code: "session_required",
        retriable: false,
      }),
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("prioriza el JWT cuando convive con una API key", async () => {
    const fetch = vi.fn<FetchTransport>().mockResolvedValue(
      envelope({ totalClients: 0 }),
    );
    const sdk = new CobraClaroClient({
      functionsBaseUrl: "https://project.supabase.co/functions/v1",
      getAccessToken: async () => "jwt-secret",
      apiKey,
      fetch,
    });

    await sdk.clientRisks();
    expect(fetch.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: "Bearer jwt-secret",
    });
  });

  it("usa la API key como respaldo cuando la sesión no entrega token", async () => {
    const fetch = vi.fn<FetchTransport>().mockResolvedValue(
      envelope({ items: [], hasMore: false }),
    );
    const sdk = new CobraClaroClient({
      functionsBaseUrl: "https://project.supabase.co/functions/v1",
      getAccessToken: () => null,
      apiKey,
      fetch,
    });

    await sdk.clients({ search: "demo" });
    expect(fetch.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: `Bearer ${apiKey}`,
    });
  });

  it("rechaza una configuración sin credenciales", () => {
    expect(
      () =>
        new CobraClaroClient({
          functionsBaseUrl: "https://project.supabase.co/functions/v1",
        }),
    ).toThrow(TypeError);
  });

  it.each([
    "cc_test_0123456789ab_" + "a".repeat(64),
    "cc_live_corta",
    "cc_live_0123456789ab_" + "a".repeat(63),
    "cc_live_0123456789AB_" + "a".repeat(64),
    "",
  ])("rechaza una API key con formato inválido: %s", (value) => {
    expect(
      () =>
        new CobraClaroClient({
          functionsBaseUrl: "https://project.supabase.co/functions/v1",
          apiKey: value,
        }),
    ).toThrow(TypeError);
  });
});
