import { describe, expect, it } from "vitest";
import { normalizeProviderWebhook } from "./normalizeProviderWebhook";
import { normalizeMetaSendResponse } from "../../../../shared/messaging-normalization";

describe("normalizeProviderWebhook", () => {
  it("normaliza estados y mensajes de todas las entradas de Meta", () => {
    const result = normalizeProviderWebhook("meta-whatsapp-v1", {
      entry: [
        {
          changes: [{
            value: {
              metadata: { phone_number_id: "account-1" },
              statuses: [{ id: "message-1", status: "delivered" }],
              messages: [{
                id: "message-2",
                from: "51999111222",
                timestamp: "1785196800",
                text: { body: "Confirmo el pago" },
              }],
            },
          }],
        },
        {
          changes: [{
            value: {
              statuses: [
                { id: "message-3", status: "read" },
                { id: "message-ignored", status: "deleted" },
              ],
            },
          }],
        },
      ],
    });
    expect(result).toEqual({
      accountId: "account-1",
      statuses: [
        { providerMessageId: "message-1", status: "delivered" },
        { providerMessageId: "message-3", status: "read" },
      ],
      inbound: [{
        providerMessageId: "message-2",
        senderPhone: "+51999111222",
        body: "Confirmo el pago",
        occurredAt: "2026-07-28T00:00:00.000Z",
      }],
    });
  });

  it("descarta eventos incompletos sin inventar identidad", () => {
    expect(
      normalizeProviderWebhook("meta-whatsapp-v1", {
        entry: [{ changes: [{ value: { messages: [{ id: "missing" }] } }] }],
      }),
    ).toEqual({ accountId: null, statuses: [], inbound: [] });
  });

  it("rechaza webhooks que mezclan cuentas", () => {
    expect(() =>
      normalizeProviderWebhook("meta-whatsapp-v1", {
        entry: [
          { changes: [{ value: { metadata: { phone_number_id: "one" } } }] },
          { changes: [{ value: { metadata: { phone_number_id: "two" } } }] },
        ],
      }),
    ).toThrow("mezcla cuentas");
  });

  it("exige que el proveedor confirme una identidad de salida", () => {
    expect(
      normalizeMetaSendResponse({ messages: [{ id: "wamid.123" }] }),
    ).toBe("wamid.123");
    expect(() => normalizeMetaSendResponse({ messages: [] })).toThrow(
      "identificador",
    );
  });
});
