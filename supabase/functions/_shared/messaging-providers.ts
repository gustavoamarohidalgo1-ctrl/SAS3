import { normalizeMetaSendResponse } from "../../../shared/messaging-normalization.ts";

export interface MessagingConnection {
  providerKey: string;
  accountId: string;
}

export interface TemplateMessage {
  organizationId: string;
  connection: MessagingConnection;
  recipient: string;
  template: string;
  language: string;
}

interface ProviderCredential {
  providerKey: string;
  token: string;
  baseUrl?: string;
}

interface ProviderAdapter {
  send(
    credential: ProviderCredential,
    message: TemplateMessage,
  ): Promise<string>;
}

function configuredCredential(
  organizationId: string,
): ProviderCredential | undefined {
  const raw = Deno.env.get("MESSAGE_PROVIDER_CREDENTIALS");
  if (!raw) return undefined;
  let parsed: Record<string, ProviderCredential>;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("MESSAGE_PROVIDER_CREDENTIALS no contiene JSON válido.");
  }
  return parsed[organizationId];
}

function credentialFor(message: TemplateMessage): ProviderCredential {
  const configured = configuredCredential(message.organizationId);
  const credential = configured ??
    (message.connection.providerKey === "meta-whatsapp-v1"
      ? {
        providerKey: "meta-whatsapp-v1",
        token: Deno.env.get("META_WHATSAPP_TOKEN") ?? "",
      }
      : undefined);
  if (
    !credential?.token ||
    credential.providerKey !== message.connection.providerKey
  ) {
    throw new Error(
      "La organización no tiene credenciales para su proveedor de mensajería.",
    );
  }
  return credential;
}

async function responseBody(response: Response) {
  return await response.json().catch(() => ({}));
}

const adapters: Record<string, ProviderAdapter> = {
  "meta-whatsapp-v1": {
    async send(credential, message) {
      const version = Deno.env.get("META_GRAPH_API_VERSION") ?? "v23.0";
      const response = await fetch(
        `https://graph.facebook.com/${version}/${message.connection.accountId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${credential.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: message.recipient,
            type: "template",
            template: {
              name: message.template,
              language: { code: message.language },
            },
          }),
          signal: AbortSignal.timeout(30_000),
        },
      );
      const body = await responseBody(response);
      if (!response.ok) {
        const providerError =
          (body as { error?: { message?: string } }).error?.message;
        throw new Error(providerError ?? `Meta respondió ${response.status}.`);
      }
      return normalizeMetaSendResponse(body);
    },
  },
  "http-template-v1": {
    async send(credential, message) {
      if (!credential.baseUrl) {
        throw new Error("El proveedor HTTP no tiene baseUrl.");
      }
      const url = new URL("/v1/template-messages", credential.baseUrl);
      if (url.protocol !== "https:") {
        throw new Error("El proveedor de mensajería debe usar HTTPS.");
      }
      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${credential.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          accountId: message.connection.accountId,
          recipient: message.recipient,
          template: message.template,
          language: message.language,
        }),
        signal: AbortSignal.timeout(30_000),
      });
      const body = await responseBody(response) as { messageId?: unknown };
      if (!response.ok) {
        throw new Error(`El proveedor HTTP respondió ${response.status}.`);
      }
      if (typeof body.messageId !== "string" || !body.messageId.trim()) {
        throw new Error("El proveedor HTTP no devolvió messageId.");
      }
      return body.messageId;
    },
  },
};

export async function sendTemplateMessage(message: TemplateMessage) {
  const adapter = adapters[message.connection.providerKey];
  if (!adapter) {
    throw new Error(
      `Proveedor de mensajería no soportado: ${message.connection.providerKey}.`,
    );
  }
  return adapter.send(credentialFor(message), message);
}
