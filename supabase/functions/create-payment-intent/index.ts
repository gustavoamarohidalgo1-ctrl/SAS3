import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { createPaymentIntent } from "../_shared/payment-providers.ts";
import { requireUserJwt } from "../_shared/require-auth.ts";
import { supabasePublishableKey, supabaseSecretKey } from "../_shared/supabase-keys.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, idempotency-key",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") {
    return Response.json({ error: "Método no permitido." }, { status: 405, headers: cors });
  }
  const authorization = request.headers.get("Authorization");
  if (!(await requireUserJwt(authorization))) {
    return Response.json({ error: "Sesión inválida." }, { status: 401, headers: cors });
  }
  const idempotencyKey = request.headers.get("Idempotency-Key") ?? "";
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  if (typeof body.invoiceId !== "string" || typeof body.amount !== "number"
      || typeof body.providerKey !== "string" || typeof body.returnUrl !== "string") {
    return Response.json({ error: "Solicitud inválida." }, { status: 400, headers: cors });
  }
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, supabasePublishableKey(), {
    global: { headers: { Authorization: authorization! } },
  });
  const prepared = await userClient.rpc("prepare_payment_intent", {
    requested_invoice_id: body.invoiceId,
    requested_amount: body.amount,
    requested_provider_key: body.providerKey,
    requested_idempotency_key: idempotencyKey,
  });
  if (prepared.error) {
    return Response.json({ error: "No se pudo preparar el pago." }, { status: 400, headers: cors });
  }
  const intent = prepared.data as {
    intentId: string; organizationId: string; amount: number; currency: string;
    status: string; checkoutUrl?: string | null; expiresAt: string;
  };
  if (intent.checkoutUrl) {
    return Response.json({ ...intent, duplicate: true }, { headers: cors });
  }
  const service = createClient(Deno.env.get("SUPABASE_URL")!, supabaseSecretKey());
  try {
    const circuit = await service.from("provider_circuit_breakers")
      .select("state,retry_after").eq("organization_id", intent.organizationId)
      .eq("provider_key", body.providerKey).maybeSingle();
    if (circuit.error) throw circuit.error;
    if (circuit.data?.state === "open" && circuit.data.retry_after
        && new Date(circuit.data.retry_after).getTime() > Date.now()) {
      return Response.json({ error: "La pasarela está temporalmente protegida; reintenta luego." },
        { status: 503, headers: cors });
    }
    const created = await createPaymentIntent({
      organizationId: intent.organizationId,
      providerKey: body.providerKey,
      idempotencyKey,
      amount: Number(intent.amount),
      currency: intent.currency,
      description: typeof body.description === "string" ? body.description : "Pago de factura",
      returnUrl: body.returnUrl,
    });
    const persisted = await service.from("payment_intents").update({
      provider_intent_id: created.providerIntentId,
      checkout_url: created.checkoutUrl,
      status: created.status,
      expires_at: created.expiresAt,
      updated_at: new Date().toISOString(),
    }).eq("id", intent.intentId).eq("organization_id", intent.organizationId);
    if (persisted.error) throw persisted.error;
    await service.rpc("record_payment_provider_outcome", {
      requested_organization_id: intent.organizationId, requested_provider_key: body.providerKey,
      requested_success: true,
    });
    return Response.json({
      intentId: intent.intentId,
      checkoutUrl: created.checkoutUrl,
      status: created.status,
      expiresAt: created.expiresAt,
      duplicate: false,
    }, { status: 201, headers: cors });
  } catch (error) {
    await service.rpc("record_payment_provider_outcome", {
      requested_organization_id: intent.organizationId, requested_provider_key: body.providerKey,
      requested_success: false,
      requested_error_code: error instanceof Error ? error.message.slice(0, 120) : "intent_failed",
    });
    return Response.json({ error: "La pasarela no pudo crear el intento." }, { status: 502, headers: cors });
  }
});
