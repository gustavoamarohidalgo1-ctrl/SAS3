// Worker programado para mensajes pendientes. Requiere WORKER_SECRET_PROCESS_MESSAGES.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { requireWorkerSecret } from "../_shared/require-auth.ts";
import { sendTemplateMessage } from "../_shared/messaging-providers.ts";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";

interface QueuedMessage {
  id: string;
  organization_id: string;
  client_id: string;
  invoice_id: string | null;
  template_name: string;
  template_language: string;
  attempts: number;
}

function nextAttempt(attempts: number) {
  const delaySeconds = Math.min(3600, 30 * 2 ** Math.max(0, attempts - 1));
  return new Date(Date.now() + delaySeconds * 1000).toISOString();
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const unauthorized = requireWorkerSecret(request, "process-messages", requestId);
  if (unauthorized) return unauthorized;

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabaseSecretKey(),
  );
  const workerId = `messages-${crypto.randomUUID()}`;
  const requestedBatch = Number(new URL(request.url).searchParams.get("batch"));
  const batchSize = Number.isFinite(requestedBatch)
    ? Math.max(1, Math.min(100, requestedBatch))
    : 25;
  const { data, error } = await supabase.rpc("claim_message_events", {
    worker_id: workerId,
    batch_size: batchSize,
  });
  if (error) {
    logEvent("error", "message_worker.claim_failed", {
      requestId,
      workerId,
      error: error.message,
    });
    return Response.json(
      { error: error.message, requestId },
      { status: 500 },
    );
  }

  const messages = (data ?? []) as QueuedMessage[];
  let sent = 0;
  let failed = 0;

  for (const message of messages) {
    try {
      const [{ data: client, error: clientError }, { data: connection }] =
        await Promise.all([
          supabase
            .from("clients")
            .select("phone, whatsapp_opt_in_at, do_not_contact")
            .eq("id", message.client_id)
            .eq("organization_id", message.organization_id)
            .single(),
          supabase
            .from("whatsapp_connections")
            .select("provider_key, provider_account_id, phone_number_id")
            .eq("organization_id", message.organization_id)
            .eq("status", "active")
            .maybeSingle(),
        ]);
      if (
        clientError ||
        !client?.phone ||
        !client.whatsapp_opt_in_at ||
        client.do_not_contact
      ) {
        throw new Error("El cliente no está habilitado para WhatsApp.");
      }
      const providerKey = connection?.provider_key;
      const accountId =
        connection?.provider_account_id ?? connection?.phone_number_id;
      if (!providerKey || !accountId) {
        throw new Error(
          "La organización no tiene un proveedor de mensajería configurado.",
        );
      }

      const providerMessageId = await sendTemplateMessage({
        organizationId: message.organization_id,
        connection: { providerKey, accountId },
        recipient: client.phone,
        template: message.template_name,
        language: message.template_language,
      });

      const { error: updateError } = await supabase
        .from("message_events")
        .update({
          status: "sent",
          provider_message_id: providerMessageId,
          sent_at: new Date().toISOString(),
          locked_at: null,
          locked_by: null,
          last_error: null,
        })
        .eq("id", message.id)
        .eq("locked_by", workerId);
      if (updateError) throw updateError;
      sent += 1;
      logEvent("info", "message_worker.sent", {
        requestId,
        workerId,
        messageId: message.id,
        organizationId: message.organization_id,
        attempts: message.attempts,
      });
    } catch (error) {
      failed += 1;
      const messageError = errorMessage(error);
      await supabase
        .from("message_events")
        .update({
          status: "failed",
          available_at: nextAttempt(message.attempts),
          locked_at: null,
          locked_by: null,
          last_error: messageError.slice(0, 1000),
        })
        .eq("id", message.id)
        .eq("locked_by", workerId);
      logEvent("warn", "message_worker.retry_scheduled", {
        requestId,
        workerId,
        messageId: message.id,
        organizationId: message.organization_id,
        attempts: message.attempts,
        error: messageError,
      });
    }
  }

  logEvent("info", "message_worker.batch_completed", {
    requestId,
    workerId,
    claimed: messages.length,
    sent,
    failed,
  });
  return Response.json({
    ok: true,
    requestId,
    workerId,
    claimed: messages.length,
    sent,
    failed,
  });
});
