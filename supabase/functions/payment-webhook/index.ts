import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { validHmacSha256Signature } from "../_shared/require-auth.ts";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";
import {
  configuredPaymentCredential,
  normalizePaymentEvent,
} from "../_shared/payment-providers.ts";

const MAX_WEBHOOK_BODY_BYTES = 1_048_576;

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (Number(request.headers.get("content-length") ?? "0") > MAX_WEBHOOK_BODY_BYTES) {
    return Response.json({ error: "El cuerpo excede el límite." }, { status: 413 });
  }
  const providerKey = request.headers.get("x-payment-provider") ?? "";
  if (!/^[a-z0-9][a-z0-9-]{2,60}$/.test(providerKey)) {
    return Response.json({ error: "Proveedor inválido." }, { status: 400 });
  }
  const rawBody = await request.text();
  if (rawBody.length > MAX_WEBHOOK_BODY_BYTES) {
    return Response.json({ error: "El cuerpo excede el límite." }, { status: 413 });
  }
  const signatureTimestamp = request.headers.get("x-payment-timestamp") ?? "";
  const timestampSeconds = Number(signatureTimestamp);
  if (!Number.isInteger(timestampSeconds)
      || Math.abs(Date.now() / 1000 - timestampSeconds) > 300) {
    return Response.json({ error: "Evento fuera de la ventana permitida." }, { status: 401 });
  }
  let event;
  try { event = normalizePaymentEvent(JSON.parse(rawBody)); } catch {
    return Response.json({ error: "Evento inválido." }, { status: 400 });
  }
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, supabaseSecretKey());
  const intentResult = await supabase.from("payment_intents")
    .select("id, organization_id")
    .eq("provider_key", providerKey)
    .eq("provider_intent_id", event.providerIntentId)
    .maybeSingle();
  if (intentResult.error || !intentResult.data) {
    return Response.json({ error: "Evento no autorizado." }, { status: 401 });
  }
  let credential;
  try {
    credential = configuredPaymentCredential(intentResult.data.organization_id, providerKey);
  } catch {
    return Response.json({ error: "Evento no autorizado." }, { status: 401 });
  }
  if (!(await validHmacSha256Signature(
    request.headers.get("x-payment-signature"),
    credential.webhookSecret,
    `${signatureTimestamp}.${rawBody}`,
  ))) {
    return Response.json({ error: "Evento no autorizado." }, { status: 401 });
  }
  const applied = await supabase.rpc("apply_payment_provider_event", {
    requested_organization_id: intentResult.data.organization_id,
    requested_provider_key: providerKey,
    requested_event_id: event.eventId,
    requested_intent_id: intentResult.data.id,
    requested_event_type: event.eventType,
    requested_status: event.status,
    requested_payload_sha256: await sha256(rawBody),
    signature_valid: true,
  });
  if (applied.error) {
    await supabase.from("dead_letter_events").upsert({
      organization_id: intentResult.data.organization_id,
      source: "payment-webhook",
      source_event_id: event.eventId,
      payload: { providerKey, event, payloadSha256: await sha256(rawBody) },
      attempts: 1,
      last_error: "No se pudo aplicar el evento normalizado.",
    }, { onConflict: "organization_id,source,source_event_id", ignoreDuplicates: true });
    return Response.json({ error: "No se pudo aplicar el evento." }, { status: 409 });
  }
  if (event.receipt) {
    const receipt = await supabase.from("payment_receipts").upsert({
      organization_id: intentResult.data.organization_id,
      payment_intent_id: intentResult.data.id,
      provider_receipt_id: event.receipt.providerReceiptId,
      issued_at: event.receipt.issuedAt,
    }, { onConflict: "payment_intent_id", ignoreDuplicates: true });
    if (receipt.error) {
      return Response.json({ error: "El evento llegó, pero falta el comprobante." }, { status: 503 });
    }
  }
  if (event.chargeback) {
    const chargeback = await supabase.from("payment_chargebacks").upsert({
      organization_id: intentResult.data.organization_id,
      payment_intent_id: intentResult.data.id,
      provider_case_id: event.chargeback.providerCaseId,
      amount: event.chargeback.amount,
      currency: event.chargeback.currency,
      status: event.chargeback.status,
      evidence_due_at: event.chargeback.evidenceDueAt ?? null,
      updated_at: new Date().toISOString(),
    }, { onConflict: "organization_id,provider_case_id" });
    if (chargeback.error) {
      return Response.json({ error: "El evento llegó, pero falta el contracargo." }, { status: 503 });
    }
  }
  return Response.json({ received: true, duplicate: applied.data?.duplicate ?? false });
});
