import { describe, expect, it, vi } from "vitest";
import {
  verifyWhatsAppSandbox,
  whatsappSandboxConfigFromEnv,
} from "./whatsapp-sandbox";

const baseEnv = {
  META_WHATSAPP_TOKEN: "token-for-sandbox-1234",
  META_PHONE_NUMBER_ID: "123456789012345",
  META_GRAPH_API_VERSION: "v25.0",
};

describe("WhatsApp sandbox", () => {
  it("valida el número sin enviar mensajes por defecto", async () => {
    const resolved = whatsappSandboxConfigFromEnv(baseEnv);
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const transport = vi.fn().mockResolvedValue(Response.json({
      id: baseEnv.META_PHONE_NUMBER_ID,
      display_phone_number: "+51 999 999 999",
      quality_rating: "GREEN",
    }));

    await expect(verifyWhatsAppSandbox(resolved.config, transport)).resolves.toEqual({
      status: "passed",
      phoneNumberId: baseEnv.META_PHONE_NUMBER_ID,
      displayPhoneNumber: "+51 999 999 999",
      qualityRating: "GREEN",
      webhook: "skipped",
      message: { status: "skipped" },
    });
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("verifica webhook y envía solo con autorización explícita", async () => {
    const resolved = whatsappSandboxConfigFromEnv({
      ...baseEnv,
      WHATSAPP_WEBHOOK_URL: "https://project.supabase.co/functions/v1/whatsapp-webhook",
      META_VERIFY_TOKEN: "verify-token-for-sandbox",
      WHATSAPP_SANDBOX_SEND: "true",
      WHATSAPP_SANDBOX_RECIPIENT: "51999999999",
      WHATSAPP_SANDBOX_TEMPLATE: "payment_reminder",
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const transport = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.searchParams.has("hub.challenge")) {
        return new Response(url.searchParams.get("hub.challenge"));
      }
      if (url.pathname.endsWith("/messages")) {
        return Response.json({ messages: [{ id: "wamid-sandbox" }] });
      }
      return Response.json({ id: baseEnv.META_PHONE_NUMBER_ID });
    });

    const report = await verifyWhatsAppSandbox(resolved.config, transport);
    expect(report.webhook).toBe("verified");
    expect(report.message).toEqual({
      status: "sent",
      providerMessageId: "wamid-sandbox",
    });
    expect(transport).toHaveBeenCalledTimes(3);
  });

  it("selecciona la credencial por organización", () => {
    const resolved = whatsappSandboxConfigFromEnv({
      META_PHONE_NUMBER_ID: baseEnv.META_PHONE_NUMBER_ID,
      WHATSAPP_SANDBOX_ORGANIZATION_ID: "organization-1",
      MESSAGE_PROVIDER_CREDENTIALS: JSON.stringify({
        "organization-1": {
          providerKey: "meta-whatsapp-v1",
          token: "organization-secret-token",
        },
      }),
    });
    expect(resolved.ok).toBe(true);
    expect(JSON.stringify(resolved)).toContain("organization-secret-token");
  });

  it("falla cerrado ante configuración incompleta", () => {
    const resolved = whatsappSandboxConfigFromEnv({
      WHATSAPP_SANDBOX_SEND: "true",
      WHATSAPP_WEBHOOK_URL: "http://insecure.example.test",
    });
    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.issues).toEqual(expect.arrayContaining([
      expect.stringContaining("META_PHONE_NUMBER_ID"),
      expect.stringContaining("WHATSAPP_WEBHOOK_URL"),
      expect.stringContaining("WHATSAPP_SANDBOX_RECIPIENT"),
    ]));
    expect(JSON.stringify(resolved.issues)).not.toContain("undefined");
  });

  it("normaliza los errores del proveedor", async () => {
    const resolved = whatsappSandboxConfigFromEnv(baseEnv);
    if (!resolved.ok) throw new Error("fixture inválida");
    const transport = vi.fn().mockResolvedValue(Response.json(
      { error: { message: "Token expirado" } },
      { status: 401 },
    ));
    await expect(
      verifyWhatsAppSandbox(resolved.config, transport),
    ).rejects.toThrow("Token expirado");
  });
});
