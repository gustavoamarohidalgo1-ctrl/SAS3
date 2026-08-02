import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  PaymentCommandGateway,
  RegisterPaymentInput,
  RegisterPaymentResult,
} from "../../domain/contracts/PaymentCommandGateway";
import { throwIfSupabaseError } from "./publicSupabaseError";

interface PaymentRpcResponse {
  paymentId: string;
  invoiceId: string;
  remainingBalance: number;
  eventId: string;
}

export class SupabasePaymentCommandGateway implements PaymentCommandGateway {
  constructor(private readonly client: SupabaseClient) {}

  async registerPayment(
    input: RegisterPaymentInput,
  ): Promise<RegisterPaymentResult> {
    const { data, error } = await this.client.rpc("register_payment", {
      invoice_id: input.invoiceId,
      amount: input.amount,
      currency: input.currency,
      method: input.method,
      reference: input.reference ?? null,
      idempotency_key: input.idempotencyKey,
    });
    throwIfSupabaseError(error, "No se pudo registrar el pago.");

    const result =
      data && typeof data === "object" && !Array.isArray(data)
        ? data as unknown as PaymentRpcResponse
        : null;
    if (
      !result ||
      typeof result.paymentId !== "string" ||
      typeof result.invoiceId !== "string" ||
      typeof result.eventId !== "string" ||
      !Number.isFinite(Number(result.remainingBalance))
    ) {
      throw new Error("El servidor no devolvió un pago válido.");
    }
    return {
      paymentId: result.paymentId,
      invoiceId: result.invoiceId,
      remainingBalance: Number(result.remainingBalance),
      eventId: result.eventId,
    };
  }
}
