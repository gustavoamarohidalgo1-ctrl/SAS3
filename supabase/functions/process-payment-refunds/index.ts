import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { createProviderRefund } from "../_shared/payment-providers.ts";
import { requireWorkerSecret } from "../_shared/require-auth.ts";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const rejected = requireWorkerSecret(request, "process-payment-refunds", requestId);
  if (rejected) return rejected;
  const service = createClient(Deno.env.get("SUPABASE_URL")!, supabaseSecretKey());
  const selected = await service.rpc("claim_approved_payment_refunds", { batch_size: 20 });
  if (selected.error) return Response.json({ error: "No se cargaron devoluciones." }, { status: 500 });
  const refunds = (selected.data ?? []) as Array<{ id: string; organizationId: string;
    paymentId: string; amount: number; currency: string; reason: string;
    providerKey?: string; providerIntentId?: string }>;
  let completed = 0;
  for (const refund of refunds) {
    try {
      if (!refund.providerIntentId || !refund.providerKey) {
        throw new Error("No existe un intento pagado conciliado con la devolución.");
      }
      const circuit = await service.from("provider_circuit_breakers").select("state,retry_after")
        .eq("organization_id", refund.organizationId).eq("provider_key", refund.providerKey)
        .maybeSingle();
      if (circuit.error) throw circuit.error;
      if (circuit.data?.state === "open" && circuit.data.retry_after
          && new Date(circuit.data.retry_after).getTime() > Date.now()) {
        throw new Error("provider_circuit_open");
      }
      const providerRefundId = await createProviderRefund({
        organizationId: refund.organizationId, providerKey: refund.providerKey,
        providerIntentId: refund.providerIntentId, refundId: refund.id,
        amount: Number(refund.amount), currency: refund.currency, reason: refund.reason,
      });
      await service.from("payment_refunds").update({ status: "refunded",
        provider_refund_id: providerRefundId, completed_at: new Date().toISOString() }).eq("id", refund.id);
      await service.rpc("record_payment_provider_outcome", {
        requested_organization_id: refund.organizationId, requested_provider_key: refund.providerKey,
        requested_success: true,
      });
      completed += 1;
    } catch (error) {
      if (refund.providerKey) await service.rpc("record_payment_provider_outcome", {
        requested_organization_id: refund.organizationId, requested_provider_key: refund.providerKey,
        requested_success: false,
        requested_error_code: error instanceof Error ? error.message.slice(0, 120) : "refund_failed",
      });
      await service.from("payment_refunds").update({ status: "failed" }).eq("id", refund.id);
      await service.from("dead_letter_events").upsert({
        organization_id: refund.organizationId, source: "payment-refund",
        source_event_id: refund.id, payload: refund, attempts: 1,
        last_error: error instanceof Error ? error.message : "Fallo de devolución",
      }, { onConflict: "organization_id,source,source_event_id" });
    }
  }
  return Response.json({ processed: refunds.length, completed, requestId });
});
