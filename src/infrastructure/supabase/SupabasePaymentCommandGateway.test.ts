import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { SupabasePaymentCommandGateway } from "./SupabasePaymentCommandGateway";

describe("SupabasePaymentCommandGateway", () => {
  it("traduce el comando al RPC transaccional", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        paymentId: "payment-1",
        invoiceId: "invoice-1",
        remainingBalance: 250,
        eventId: "event-1",
      },
      error: null,
    });
    const client = { rpc } as unknown as SupabaseClient;
    const gateway = new SupabasePaymentCommandGateway(client);

    const result = await gateway.registerPayment({
      invoiceId: "invoice-1",
      amount: 750,
      currency: "PEN",
      method: "transfer",
      reference: "BCP-1",
      idempotencyKey: "command-123",
    });

    expect(rpc).toHaveBeenCalledWith("register_payment", {
      invoice_id: "invoice-1",
      amount: 750,
      currency: "PEN",
      method: "transfer",
      reference: "BCP-1",
      idempotency_key: "command-123",
    });
    expect(result.remainingBalance).toBe(250);
  });

  it("falla cerrado sin exponer el error interno del servidor", async () => {
    const error = new Error("transaction failed");
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: null, error }),
    } as unknown as SupabaseClient;

    await expect(
      new SupabasePaymentCommandGateway(client).registerPayment({
        invoiceId: "invoice-1",
        amount: 750,
        currency: "PEN",
        method: "transfer",
        idempotencyKey: "command-123",
      }),
    ).rejects.toThrow("No se pudo registrar el pago.");
  });
});
