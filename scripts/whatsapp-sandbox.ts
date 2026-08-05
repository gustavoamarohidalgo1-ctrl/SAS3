import { pathToFileURL } from "node:url";

type Environment = Record<string, string | undefined>;

export interface WhatsAppSandboxConfig {
  token: string;
  phoneNumberId: string;
  graphVersion: string;
  webhookUrl?: string;
  verifyToken?: string;
  sendMessage: boolean;
  recipient?: string;
  template?: string;
  language: string;
}

export interface WhatsAppSandboxReport {
  status: "passed";
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  qualityRating: string | null;
  webhook: "verified" | "skipped";
  message: { status: "sent"; providerMessageId: string } | { status: "skipped" };
}

export type WhatsAppSandboxConfigResult =
  | { ok: true; config: WhatsAppSandboxConfig }
  | { ok: false; issues: string[] };

function value(env: Environment, name: string) {
  return env[name]?.trim() ?? "";
}

function credentialToken(env: Environment, issues: string[]) {
  const legacy = value(env, "META_WHATSAPP_TOKEN");
  if (legacy) return legacy;
  const raw = value(env, "MESSAGE_PROVIDER_CREDENTIALS");
  const organizationId = value(env, "WHATSAPP_SANDBOX_ORGANIZATION_ID");
  if (!raw) {
    issues.push(
      "Define META_WHATSAPP_TOKEN o MESSAGE_PROVIDER_CREDENTIALS para el sandbox.",
    );
    return "";
  }
  if (!organizationId) {
    issues.push(
      "WHATSAPP_SANDBOX_ORGANIZATION_ID es obligatorio al usar credenciales por organización.",
    );
    return "";
  }
  try {
    const credentials = JSON.parse(raw) as Record<
      string,
      { providerKey?: unknown; token?: unknown }
    >;
    const credential = credentials[organizationId];
    if (
      credential?.providerKey !== "meta-whatsapp-v1" ||
      typeof credential.token !== "string"
    ) {
      issues.push(
        "La organización del sandbox no tiene una credencial meta-whatsapp-v1.",
      );
      return "";
    }
    return credential.token.trim();
  } catch {
    issues.push("MESSAGE_PROVIDER_CREDENTIALS no contiene JSON válido.");
    return "";
  }
}

function httpsUrl(raw: string) {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

export function whatsappSandboxConfigFromEnv(
  env: Environment,
): WhatsAppSandboxConfigResult {
  const issues: string[] = [];
  const token = credentialToken(env, issues);
  if (token.length < 16) issues.push("El token de WhatsApp es demasiado corto.");

  const phoneNumberId = value(env, "META_PHONE_NUMBER_ID");
  if (!/^\d{5,30}$/u.test(phoneNumberId)) {
    issues.push("META_PHONE_NUMBER_ID debe ser un identificador numérico válido.");
  }
  const graphVersion = value(env, "META_GRAPH_API_VERSION") || "v23.0";
  if (!/^v\d{1,2}\.\d{1,2}$/u.test(graphVersion)) {
    issues.push("META_GRAPH_API_VERSION debe tener el formato vNN.N.");
  }

  const rawWebhookUrl = value(env, "WHATSAPP_WEBHOOK_URL");
  const webhookUrl = rawWebhookUrl ? httpsUrl(rawWebhookUrl) : undefined;
  const verifyToken = value(env, "META_VERIFY_TOKEN") || undefined;
  if (rawWebhookUrl && !webhookUrl) {
    issues.push("WHATSAPP_WEBHOOK_URL debe ser HTTPS y no contener credenciales.");
  }
  if (webhookUrl && (!verifyToken || verifyToken.length < 16)) {
    issues.push("META_VERIFY_TOKEN es obligatorio para verificar el webhook.");
  }

  const sendMessage = value(env, "WHATSAPP_SANDBOX_SEND") === "true";
  const recipient = value(env, "WHATSAPP_SANDBOX_RECIPIENT") || undefined;
  const template = value(env, "WHATSAPP_SANDBOX_TEMPLATE") || undefined;
  const language = value(env, "WHATSAPP_SANDBOX_LANGUAGE") || "es_PE";
  if (sendMessage && !/^\d{8,15}$/u.test(recipient ?? "")) {
    issues.push(
      "WHATSAPP_SANDBOX_RECIPIENT debe contener 8–15 dígitos E.164 sin '+'.",
    );
  }
  if (sendMessage && !/^[a-z0-9_]{1,512}$/u.test(template ?? "")) {
    issues.push("WHATSAPP_SANDBOX_TEMPLATE debe ser una plantilla aprobada válida.");
  }
  if (!/^[a-z]{2}(?:_[A-Z]{2})?$/u.test(language)) {
    issues.push("WHATSAPP_SANDBOX_LANGUAGE debe usar un código como es_PE.");
  }

  if (issues.length) return { ok: false, issues };
  return {
    ok: true,
    config: {
      token,
      phoneNumberId,
      graphVersion,
      webhookUrl,
      verifyToken,
      sendMessage,
      recipient,
      template,
      language,
    },
  };
}

async function jsonBody(response: Response): Promise<Record<string, unknown>> {
  const body = await response.text();
  if (body.length > 131_072) throw new Error("Meta devolvió una respuesta excesiva.");
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    throw new Error("Meta no devolvió JSON válido.");
  }
}

function providerFailure(body: Record<string, unknown>, status: number) {
  const error = body.error;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return `Meta respondió ${status}.`;
}

export async function verifyWhatsAppSandbox(
  config: WhatsAppSandboxConfig,
  transport: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<WhatsAppSandboxReport> {
  const graphBase = `https://graph.facebook.com/${config.graphVersion}`;
  const numberUrl = new URL(`${graphBase}/${config.phoneNumberId}`);
  numberUrl.searchParams.set(
    "fields",
    "id,display_phone_number,verified_name,quality_rating",
  );
  const numberResponse = await transport(numberUrl, {
    headers: { Authorization: `Bearer ${config.token}` },
    signal: AbortSignal.timeout(15_000),
  });
  const number = await jsonBody(numberResponse);
  if (!numberResponse.ok) throw new Error(providerFailure(number, numberResponse.status));
  if (String(number.id ?? "") !== config.phoneNumberId) {
    throw new Error("Meta devolvió un número distinto al configurado.");
  }

  let webhook: WhatsAppSandboxReport["webhook"] = "skipped";
  if (config.webhookUrl && config.verifyToken) {
    const challenge = `cobraclaro-${crypto.randomUUID()}`;
    const webhookUrl = new URL(config.webhookUrl);
    webhookUrl.searchParams.set("hub.mode", "subscribe");
    webhookUrl.searchParams.set("hub.verify_token", config.verifyToken);
    webhookUrl.searchParams.set("hub.challenge", challenge);
    const response = await transport(webhookUrl, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok || (await response.text()).trim() !== challenge) {
      throw new Error("El webhook no confirmó el challenge del sandbox.");
    }
    webhook = "verified";
  }

  let message: WhatsAppSandboxReport["message"] = { status: "skipped" };
  if (config.sendMessage && config.recipient && config.template) {
    const response = await transport(`${graphBase}/${config.phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: config.recipient,
        type: "template",
        template: {
          name: config.template,
          language: { code: config.language },
        },
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const body = await jsonBody(response);
    if (!response.ok) throw new Error(providerFailure(body, response.status));
    const providerMessageId = (
      body.messages as Array<{ id?: unknown }> | undefined
    )?.[0]?.id;
    if (typeof providerMessageId !== "string" || !providerMessageId) {
      throw new Error("Meta no devolvió el identificador del mensaje de prueba.");
    }
    message = { status: "sent", providerMessageId };
  }

  return {
    status: "passed",
    phoneNumberId: config.phoneNumberId,
    displayPhoneNumber:
      typeof number.display_phone_number === "string"
        ? number.display_phone_number
        : null,
    qualityRating:
      typeof number.quality_rating === "string" ? number.quality_rating : null,
    webhook,
    message,
  };
}

const invokedPath = process.argv[1] ? pathToFileURL(process.argv[1]).href : undefined;
if (import.meta.url === invokedPath) {
  const resolved = whatsappSandboxConfigFromEnv(process.env);
  if (!resolved.ok) {
    console.error(JSON.stringify({ status: "failed", issues: resolved.issues }, null, 2));
    process.exitCode = 2;
  } else {
    try {
      console.log(JSON.stringify(await verifyWhatsAppSandbox(resolved.config), null, 2));
    } catch (cause) {
      console.error(JSON.stringify({
        status: "failed",
        error: cause instanceof Error ? cause.message : "Fallo desconocido del sandbox.",
      }, null, 2));
      process.exitCode = 1;
    }
  }
}
