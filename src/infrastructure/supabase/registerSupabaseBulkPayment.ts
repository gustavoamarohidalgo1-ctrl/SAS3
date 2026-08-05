import type { SupabaseClient } from "@supabase/supabase-js";
import type { RegisterBulkPaymentServerCommand } from "../../domain/contracts/WorkspaceGateway";
import { throwIfSupabaseError } from "./publicSupabaseError";

export async function registerSupabaseBulkPayment(
  client: SupabaseClient,
  command: RegisterBulkPaymentServerCommand,
) {
  const { error } = await client.rpc("register_bulk_payment", {
    payment_items: command.payments.map((payment) => ({
      invoiceId: payment.invoiceId,
      amount: payment.amount,
      currency: payment.currency,
    })),
    method: command.method,
    reference: command.reference ?? null,
    idempotency_key: command.commandId,
  });
  throwIfSupabaseError(error);
}
