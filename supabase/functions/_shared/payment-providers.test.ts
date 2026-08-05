import { afterEach, describe, expect, it, vi } from "vitest";
import { createPaymentIntent, createProviderRefund, fetchProviderSettlements,
  normalizePaymentEvent, normalizeSettlement } from "./payment-providers";

afterEach(() => vi.restoreAllMocks());

describe("payment provider boundary", () => {
  const credential = {
    providerKey: "http-payments-v1",
    baseUrl: "https://payments.example.test",
    token: "provider-token",
    webhookSecret: "webhook-secret-long-enough",
  };

  it("crea un intento idempotente y normaliza la respuesta", async () => {
    const transport = vi.fn().mockResolvedValue(Response.json({
      intentId: "provider-intent-1",
      checkoutUrl: "https://checkout.example.test/pay/1",
      status: "pending",
      expiresAt: "2026-08-04T12:00:00Z",
    }));
    await expect(createPaymentIntent({
      organizationId: "organization-1", providerKey: "http-payments-v1",
      idempotencyKey: "payment-command-1", amount: 125, currency: "PEN",
      description: "Factura F001", returnUrl: "https://app.example.test/return",
    }, () => credential, transport)).resolves.toMatchObject({
      providerIntentId: "provider-intent-1", status: "pending",
    });
    expect(transport).toHaveBeenCalledWith(
      new URL("https://payments.example.test/v1/payment-intents"),
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "Idempotency-Key": "payment-command-1" }),
      }),
    );
  });

  it("normaliza eventos y comprobantes del proveedor", () => {
    expect(normalizePaymentEvent({
      eventId: "event-1", intentId: "intent-1", type: "payment.paid",
      status: "paid", receipt: { id: "receipt-1", issuedAt: "2026-08-03T12:00:00Z" },
    })).toMatchObject({
      eventId: "event-1", providerIntentId: "intent-1", status: "paid",
      receipt: { providerReceiptId: "receipt-1" },
    });
  });

  it("ejecuta devoluciones idempotentes y normaliza contracargos", async () => {
    const transport = vi.fn().mockResolvedValue(Response.json({ refundId: "provider-refund-1" }));
    await expect(createProviderRefund({ organizationId: "organization-1",
      providerKey: "http-payments-v1", providerIntentId: "provider-intent-1",
      refundId: "refund-command-1", amount: 25, currency: "PEN",
      reason: "Cobro duplicado confirmado" }, () => credential, transport))
      .resolves.toBe("provider-refund-1");
    expect(transport).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({
      headers: expect.objectContaining({ "Idempotency-Key": "refund-command-1" }),
    }));
    expect(normalizePaymentEvent({ eventId: "event-2", intentId: "intent-1",
      type: "chargeback.opened", status: "paid", chargeback: { id: "case-1",
        amount: 25, currency: "PEN", status: "opened" } })).toMatchObject({
      chargeback: { providerCaseId: "case-1", status: "opened" },
    });
  });

  it("falla cerrado ante credenciales, estados y respuestas inseguras", async () => {
    await expect(createPaymentIntent({
      organizationId: "organization-1", providerKey: "http-payments-v1",
      idempotencyKey: "payment-command-1", amount: 10, currency: "PEN",
      description: "Factura", returnUrl: "https://app.example.test",
    }, () => ({ ...credential, baseUrl: "http://payments.example.test" })))
      .rejects.toThrow("credencial");
    expect(() => normalizePaymentEvent({
      eventId: "event-1", intentId: "intent-1", type: "payment.unknown", status: "refunded",
    })).toThrow("estado desconocido");
  });

  it("normaliza liquidaciones y valida todos sus totales", async () => {
    const settlement = { providerKey: "http-payments-v1", settlementId: "settlement-1",
      currency: "PEN", grossAmount: 100, feeAmount: 3, taxAmount: 1, netAmount: 96,
      settledAt: "2026-08-03T12:00:00Z", lines: [{ transactionId: "transaction-1",
        intentId: "intent-1", grossAmount: 100, feeAmount: 3, taxAmount: 1,
        netAmount: 96, currency: "PEN" }] };
    expect(normalizeSettlement(settlement)).toMatchObject({ netAmount: 96,
      lines: [{ providerIntentId: "intent-1" }] });
    expect(() => normalizeSettlement({ ...settlement, netAmount: 95 })).toThrow("no cuadra");
    const transport = vi.fn().mockResolvedValue(Response.json({ settlements: [settlement] }));
    await expect(fetchProviderSettlements({ organizationId: "organization-1",
      providerKey: "http-payments-v1", since: "2026-08-01T00:00:00Z" },
    () => credential, transport)).resolves.toHaveLength(1);
  });
});
