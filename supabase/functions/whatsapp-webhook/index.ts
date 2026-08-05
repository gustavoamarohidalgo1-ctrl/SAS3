// Webhook de Meta: valida la suscripción y registra estados/respuestas.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { normalizeMetaWebhook } from "../../../shared/messaging-normalization.ts";
import { validHmacSha256Signature } from "../_shared/require-auth.ts";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";

// Los payloads reales de Meta son de pocos KB; 1 MiB es un techo holgado
// para evitar que cuerpos arbitrariamente grandes se carguen en memoria
// antes de verificar la firma.
const MAX_WEBHOOK_BODY_BYTES = 1_048_576;

async function validMetaSignature(request: Request, body: string) {
  return validHmacSha256Signature(
    request.headers.get("x-hub-signature-256"),
    Deno.env.get("META_APP_SECRET"),
    body,
  );
}

Deno.serve(async (request) => {
  const url = new URL(request.url);
  if (request.method === "GET") {
    const valid =
      url.searchParams.get("hub.mode") === "subscribe" &&
      url.searchParams.get("hub.verify_token") === Deno.env.get("META_VERIFY_TOKEN");
    return new Response(valid ? url.searchParams.get("hub.challenge") ?? "" : "Forbidden", {
      status: valid ? 200 : 403,
    });
  }

  if (Number(request.headers.get("content-length") ?? "0") > MAX_WEBHOOK_BODY_BYTES) {
    return Response.json({ error: "El cuerpo excede el límite." }, { status: 413 });
  }
  const rawBody = await request.text();
  if (rawBody.length > MAX_WEBHOOK_BODY_BYTES) {
    return Response.json({ error: "El cuerpo excede el límite." }, { status: 413 });
  }
  if (!(await validMetaSignature(request, rawBody))) {
    return Response.json({ error: "Firma inválida." }, { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "JSON inválido." }, { status: 400 });
  }
  let webhook;
  try {
    webhook = normalizeMetaWebhook(payload);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Webhook inválido." },
      { status: 400 },
    );
  }
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabaseSecretKey(),
  );
  for (const status of webhook.statuses) {
    const { error } = await supabase
      .from("message_events")
      .update({ status: status.status })
      .eq("provider_message_id", status.providerMessageId);
    if (error) {
      return Response.json(
        { error: "No se pudo registrar el estado." },
        { status: 500 },
      );
    }
  }
  const connectionResult = webhook.accountId
    ? await supabase
      .from("whatsapp_connections")
      .select("organization_id")
      .eq("provider_key", "meta-whatsapp-v1")
      .eq("provider_account_id", webhook.accountId)
      .eq("status", "active")
      .maybeSingle()
    : { data: null, error: null };
  if (connectionResult.error) {
    return Response.json(
      { error: "No se pudo resolver la conexión de mensajería." },
      { status: 500 },
    );
  }
  const connection = connectionResult.data;
  if (connection) {
    for (const message of webhook.inbound) {
      const { data: client } = await supabase
        .from("clients")
        .select("id")
        .eq("organization_id", connection.organization_id)
        .eq("phone", message.senderPhone)
        .maybeSingle();
      if (client) {
        const { error } = await supabase.from("message_events").upsert({
          organization_id: connection.organization_id,
          client_id: client.id,
          direction: "inbound",
          provider_message_id: message.providerMessageId,
          body: message.body,
          status: "delivered",
          sent_at: message.occurredAt,
        }, { onConflict: "provider_message_id", ignoreDuplicates: true });
        if (error) {
          return Response.json(
            { error: "No se pudo registrar el mensaje entrante." },
            { status: 500 },
          );
        }
      }
    }
  }
  // No se infieren compromisos financieros automáticamente.
  return Response.json({ received: true });
});
