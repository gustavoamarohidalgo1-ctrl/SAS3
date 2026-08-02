import {
  normalizeMetaWebhook,
  type CanonicalMessagingWebhook,
} from "../../../../shared/messaging-normalization";

export function normalizeProviderWebhook(
  providerKey: "meta-whatsapp-v1",
  payload: unknown,
): CanonicalMessagingWebhook {
  if (providerKey === "meta-whatsapp-v1") {
    return normalizeMetaWebhook(payload);
  }
  throw new Error(`Proveedor de mensajería no soportado: ${providerKey}.`);
}
