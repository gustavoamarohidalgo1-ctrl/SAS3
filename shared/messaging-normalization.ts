export type CanonicalMessageStatus =
  | "sent"
  | "delivered"
  | "read"
  | "failed";

export interface CanonicalDeliveryUpdate {
  providerMessageId: string;
  status: CanonicalMessageStatus;
}

export interface CanonicalInboundMessage {
  providerMessageId: string;
  senderPhone: string;
  body: string | null;
  occurredAt: string;
}

export interface CanonicalMessagingWebhook {
  accountId: string | null;
  statuses: CanonicalDeliveryUpdate[];
  inbound: CanonicalInboundMessage[];
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;
}

function nonEmpty(value: unknown) {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function metaStatus(value: unknown): CanonicalMessageStatus | undefined {
  return ["sent", "delivered", "read", "failed"].includes(String(value))
    ? (value as CanonicalMessageStatus)
    : undefined;
}

function arrayProperty(
  value: Record<string, unknown> | undefined,
  key: string,
): unknown[] {
  const property = value?.[key];
  return Array.isArray(property) ? property : [];
}

function deliveryUpdate(value: unknown): CanonicalDeliveryUpdate | undefined {
  const status = object(value);
  const providerMessageId = nonEmpty(status?.id);
  const normalizedStatus = metaStatus(status?.status);
  return providerMessageId && normalizedStatus
    ? { providerMessageId, status: normalizedStatus }
    : undefined;
}

function inboundMessage(value: unknown): CanonicalInboundMessage | undefined {
  const message = object(value);
  const providerMessageId = nonEmpty(message?.id);
  const sender = nonEmpty(message?.from);
  const timestamp = Number(message?.timestamp);
  if (
    !providerMessageId ||
    !sender ||
    !Number.isFinite(timestamp) ||
    timestamp <= 0
  ) {
    return undefined;
  }
  return {
    providerMessageId,
    senderPhone: `+${sender.replace(/^\+/u, "")}`,
    body: nonEmpty(object(message?.text)?.body) ?? null,
    occurredAt: new Date(timestamp * 1000).toISOString(),
  };
}

export function normalizeMetaSendResponse(payload: unknown): string {
  const root = object(payload);
  const messages = Array.isArray(root?.messages) ? root.messages : [];
  const messageId = nonEmpty(object(messages[0])?.id);
  if (!messageId) {
    throw new Error("Meta no devolvió un identificador de mensaje.");
  }
  return messageId;
}

export function normalizeMetaWebhook(
  payload: unknown,
): CanonicalMessagingWebhook {
  const root = object(payload);
  const entries = arrayProperty(root, "entry");
  const result: CanonicalMessagingWebhook = {
    accountId: null,
    statuses: [],
    inbound: [],
  };

  for (const rawEntry of entries) {
    for (const rawChange of arrayProperty(object(rawEntry), "changes")) {
      const value = object(object(rawChange)?.value);
      const accountId = nonEmpty(object(value?.metadata)?.phone_number_id);
      if (
        accountId &&
        result.accountId &&
        accountId !== result.accountId
      ) {
        throw new Error(
          "El webhook mezcla cuentas de mensajería incompatibles.",
        );
      }
      if (accountId) result.accountId = accountId;

      for (const rawStatus of arrayProperty(value, "statuses")) {
        const update = deliveryUpdate(rawStatus);
        if (update) result.statuses.push(update);
      }

      for (const rawMessage of arrayProperty(value, "messages")) {
        const message = inboundMessage(rawMessage);
        if (message) result.inbound.push(message);
      }
    }
  }
  return result;
}
