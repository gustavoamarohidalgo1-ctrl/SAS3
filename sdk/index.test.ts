import { describe, expect, it, vi } from "vitest";
import {
  CobraClaroApiError,
  CobraClaroClient,
  CobraClaroNetworkError,
  CobraClaroProtocolError,
  type FetchTransport,
} from "./index";

const envelope = (data: unknown, status = 200) =>
  new Response(
    JSON.stringify({
      apiVersion: "2026-07-27",
      requestId: "request-1",
      data,
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );

function client(fetch: FetchTransport) {
  return new CobraClaroClient({
    functionsBaseUrl: "https://project.supabase.co/functions/v1/",
    getAccessToken: async () => "jwt-secret",
    fetch,
  });
}

describe("CobraClaro client SDK", () => {
  it("envía un comando sanitizado con JWT e idempotencia estable", async () => {
    const fetch = vi.fn<FetchTransport>().mockResolvedValue(
      envelope({ invoiceId: "invoice-1", eventId: "event-1" }, 201),
    );
    const sdk = client(fetch);
    const input = {
      clientId: "client-1",
      number: "F-001",
      issuedAt: "2026-07-27",
      dueAt: "2026-08-27",
      currency: "PEN" as const,
      amount: 100,
      organizationId: "must-not-leak",
    };

    await expect(
      sdk.createInvoice(input, { idempotencyKey: "mobile-command-001" }),
    ).resolves.toMatchObject({
      requestId: "request-1",
      data: { invoiceId: "invoice-1" },
    });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe(
      "https://project.supabase.co/functions/v1/command-api-v1/invoices",
    );
    expect(init?.headers).toMatchObject({
      Authorization: "Bearer jwt-secret",
      "Idempotency-Key": "mobile-command-001",
    });
    expect(JSON.parse(String(init?.body))).not.toHaveProperty("organizationId");
  });

  it("construye lecturas con query encoding y sin headers de comando", async () => {
    const fetch = vi.fn<FetchTransport>().mockResolvedValue(
      envelope({ items: [], hasMore: false }),
    );
    await client(fetch).invoices({
      search: "A&B",
      status: "overdue",
      pageSize: 25,
      cursor: "opaque_cursor",
    });
    expect(fetch.mock.calls[0][0]).toBe(
      "https://project.supabase.co/functions/v1/read-api-v1/invoices" +
        "?search=A%26B&status=overdue&pageSize=25&cursor=opaque_cursor",
    );
    expect(fetch.mock.calls[0][1]?.headers).not.toHaveProperty(
      "Idempotency-Key",
    );
  });

  it("falla antes de la red sin sesión o clave idempotente válida", async () => {
    const fetch = vi.fn<FetchTransport>();
    const withoutSession = new CobraClaroClient({
      functionsBaseUrl: "https://project.supabase.co/functions/v1",
      getAccessToken: () => null,
      fetch,
    });
    await expect(withoutSession.portfolio()).rejects.toMatchObject({
      code: "session_required",
      retriable: false,
    });
    expect(() =>
      client(fetch).createInvoice(
        {
          clientId: "client-1",
          number: "F-1",
          issuedAt: "2026-07-27",
          dueAt: "2026-08-27",
          currency: "PEN",
          amount: 1,
        },
        { idempotencyKey: "short" },
      ),
    ).toThrow("idempotencyKey");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("clasifica errores API sin decidir reintentos financieros", async () => {
    const apiFailure = vi.fn<FetchTransport>().mockResolvedValue(
      new Response(
        JSON.stringify({
          apiVersion: "2026-07-27",
          requestId: "request-2",
          error: {
            code: "idempotency_conflict",
            message: "La clave fue utilizada.",
          },
        }),
        { status: 409 },
      ),
    );
    await expect(
      client(apiFailure).registerPayment(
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
        status: 409,
        code: "idempotency_conflict",
        requestId: "request-2",
        retriable: false,
      }),
    );
  });

  it("distingue fallo de red, cancelación y protocolo", async () => {
    const network = vi.fn<FetchTransport>().mockRejectedValue(
      new Error("socket details"),
    );
    await expect(client(network).portfolio()).rejects.toEqual(
      expect.objectContaining<CobraClaroNetworkError>({ retriable: true }),
    );

    const malformed = vi.fn<FetchTransport>().mockResolvedValue(
      new Response("not-json", { status: 502 }),
    );
    await expect(client(malformed).portfolio()).rejects.toBeInstanceOf(
      CobraClaroProtocolError,
    );
  });

  it.each([
    "https://user:secret@example.com/functions/v1",
    "http://api.example.com/functions/v1",
    "https://api.example.com/functions/v1?token=x",
  ])("rechaza una base URL insegura: %s", (baseUrl) => {
    expect(
      () =>
        new CobraClaroClient({
          functionsBaseUrl: baseUrl,
          getAccessToken: () => "jwt",
        }),
    ).toThrow(TypeError);
  });
});
