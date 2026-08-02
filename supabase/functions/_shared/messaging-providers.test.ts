import { afterEach, describe, expect, it, vi } from "vitest";
import {
  sendTemplateMessage,
  type TemplateMessage,
} from "./messaging-providers";

const baseMessage: TemplateMessage = {
  organizationId: "organization-1",
  connection: {
    providerKey: "meta-whatsapp-v1",
    accountId: "phone-number-1",
  },
  recipient: "+51999999999",
  template: "payment_reminder",
  language: "es_PE",
};

function environment(values: Record<string, string | undefined>) {
  vi.stubGlobal("Deno", {
    env: { get: (name: string) => values[name] },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("messaging providers", () => {
  it("envía una plantilla Meta con la credencial legada", async () => {
    environment({
      META_WHATSAPP_TOKEN: "meta-token",
      META_GRAPH_API_VERSION: "v25.0",
    });
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ messages: [{ id: "wamid-1" }] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendTemplateMessage(baseMessage)).resolves.toBe("wamid-1");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://graph.facebook.com/v25.0/phone-number-1/messages",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer meta-token",
        }),
      }),
    );
  });

  it("usa el adaptador HTTP configurado por organización", async () => {
    environment({
      MESSAGE_PROVIDER_CREDENTIALS: JSON.stringify({
        "organization-1": {
          providerKey: "http-template-v1",
          token: "organization-token",
          baseUrl: "https://messages.example.test",
        },
      }),
    });
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ messageId: "provider-message-1" }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      sendTemplateMessage({
        ...baseMessage,
        connection: {
          providerKey: "http-template-v1",
          accountId: "account-1",
        },
      }),
    ).resolves.toBe("provider-message-1");
  });

  it("rechaza credenciales inválidas, proveedores desconocidos y HTTP", async () => {
    environment({ MESSAGE_PROVIDER_CREDENTIALS: "not-json" });
    await expect(sendTemplateMessage(baseMessage)).rejects.toThrow(
      "no contiene JSON válido",
    );

    environment({});
    await expect(
      sendTemplateMessage({
        ...baseMessage,
        connection: { providerKey: "unknown-v1", accountId: "account-1" },
      }),
    ).rejects.toThrow("no soportado");

    environment({
      MESSAGE_PROVIDER_CREDENTIALS: JSON.stringify({
        "organization-1": {
          providerKey: "http-template-v1",
          token: "organization-token",
          baseUrl: "http://messages.example.test",
        },
      }),
    });
    await expect(
      sendTemplateMessage({
        ...baseMessage,
        connection: {
          providerKey: "http-template-v1",
          accountId: "account-1",
        },
      }),
    ).rejects.toThrow("debe usar HTTPS");
  });

  it("normaliza errores y respuestas incompletas de proveedores", async () => {
    environment({ META_WHATSAPP_TOKEN: "meta-token" });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          { error: { message: "Plantilla rechazada" } },
          { status: 400 },
        ),
      ),
    );
    await expect(sendTemplateMessage(baseMessage)).rejects.toThrow(
      "Plantilla rechazada",
    );

    environment({
      MESSAGE_PROVIDER_CREDENTIALS: JSON.stringify({
        "organization-1": {
          providerKey: "http-template-v1",
          token: "organization-token",
          baseUrl: "https://messages.example.test",
        },
      }),
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({})));
    await expect(
      sendTemplateMessage({
        ...baseMessage,
        connection: {
          providerKey: "http-template-v1",
          accountId: "account-1",
        },
      }),
    ).rejects.toThrow("no devolvió messageId");
  });
});
