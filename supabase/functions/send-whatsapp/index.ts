// Encola un mensaje; nunca llama a Meta dentro de la solicitud del usuario.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { requireUserJwt } from "../_shared/require-auth.ts";
import { supabasePublishableKey } from "../_shared/supabase-keys.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, idempotency-key",
};

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization) {
      return Response.json(
        { ok: false, error: "Sesión requerida.", requestId },
        { status: 401, headers: cors },
      );
    }
    const idempotencyKey = request.headers.get("Idempotency-Key");
    if (!idempotencyKey || idempotencyKey.length < 8) {
      return Response.json(
        {
          ok: false,
          error: "Envía una cabecera Idempotency-Key de al menos 8 caracteres.",
          requestId,
        },
        { status: 400, headers: cors },
      );
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      supabasePublishableKey(),
      { global: { headers: { Authorization: authorization } } },
    );
    const user = await requireUserJwt(authorization);
    if (!user) throw new Error("Sesión inválida.");

    const {
      clientId,
      invoiceId = null,
      template,
      language = "es",
    } = await request.json();
    const { data, error } = await supabase.rpc("enqueue_whatsapp_message", {
      client_id: clientId,
      invoice_id: invoiceId,
      template_name: template,
      template_language: language,
      idempotency_key: idempotencyKey,
    });
    if (error) throw error;

    logEvent("info", "whatsapp.message_queued", {
      requestId,
      userId: user.id,
      messageId: data?.messageId,
      duplicate: data?.duplicate,
    });
    return Response.json(
      { ok: true, queued: true, requestId, ...data },
      { status: 202, headers: cors },
    );
  } catch (error) {
    logEvent("error", "whatsapp.enqueue_failed", {
      requestId,
      error: errorMessage(error),
    });
    return Response.json(
      { ok: false, error: errorMessage(error), requestId },
      { status: 400, headers: cors },
    );
  }
});
