import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { bearerToken } from "../_shared/require-auth.ts";
import {
  supabasePublishableKey,
  supabaseSecretKey,
} from "../_shared/supabase-keys.ts";

const headers = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ALLOWED_ORIGIN") ?? "",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

interface InvitationInput {
  email: string;
  role: "admin" | "collector" | "sales";
  commandId: string;
}

async function invitationInput(request: Request): Promise<InvitationInput | null> {
  const body = await request.json().catch(() => null) as {
    email?: unknown;
    role?: unknown;
    commandId?: unknown;
  } | null;
  const email =
    typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const role = typeof body?.role === "string" ? body.role : "";
  const commandId =
    typeof body?.commandId === "string" ? body.commandId : "";
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) ||
    !["admin", "collector", "sales"].includes(role) ||
    commandId.length < 8
  ) {
    return null;
  }
  return { email, role: role as InvitationInput["role"], commandId };
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") {
    return Response.json({ error: "Método no permitido.", requestId }, {
      status: 405,
      headers,
    });
  }
  const authorization = request.headers.get("authorization") ?? "";
  if (!bearerToken(request)) {
    return Response.json({ error: "No autorizado.", requestId }, {
      status: 401,
      headers,
    });
  }
  const input = await invitationInput(request);
  if (!input) {
    return Response.json({ error: "La invitación no es válida.", requestId }, {
      status: 400,
      headers,
    });
  }
  const { email, role, commandId } = input;

  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, supabasePublishableKey(), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const adminClient = createClient(
    url,
    supabaseSecretKey(),
    { auth: { persistSession: false } },
  );
  let invitationId = "";
  try {
    const { data, error } = await userClient.rpc("execute_team_command", {
      command_type: "invite_member",
      requested_payload: { email, role },
      idempotency_key: commandId,
    });
    if (error) {
      return Response.json({ error: error.message, requestId }, {
        status: 403,
        headers,
      });
    }
    invitationId = String((data as { entityId?: unknown })?.entityId ?? "");
    const invitation = await adminClient
      .from("organization_invitations")
      .select("delivery_status")
      .eq("id", invitationId)
      .single();
    if (invitation.error) throw invitation.error;
    if (invitation.data.delivery_status === "sent") {
      return Response.json(
        { ok: true, duplicate: true, requestId },
        { status: 200, headers },
      );
    }
    const redirectTo = Deno.env.get("TEAM_INVITE_REDIRECT_URL");
    if (!redirectTo) throw new Error("TEAM_INVITE_REDIRECT_URL no configurado.");
    const invited = await adminClient.auth.admin.inviteUserByEmail(email, {
      redirectTo,
      data: { invited_role: role },
    });
    if (invited.error || !invited.data.user) {
      throw invited.error ?? new Error("Auth no devolvió el usuario invitado.");
    }
    const { error: deliveryError } = await adminClient
      .from("organization_invitations")
      .update({
        auth_user_id: invited.data.user.id,
        delivery_status: "sent",
        delivery_error: null,
        delivered_at: new Date().toISOString(),
      })
      .eq("id", invitationId);
    if (deliveryError) throw deliveryError;
    logEvent("info", "team_invitation.sent", { requestId, invitationId });
    return Response.json({ ok: true, requestId }, { status: 202, headers });
  } catch (error) {
    if (invitationId) {
      await adminClient
        .from("organization_invitations")
        .update({
          delivery_status: "failed",
          delivery_error: errorMessage(error).slice(0, 500),
        })
        .eq("id", invitationId);
    }
    logEvent("error", "team_invitation.failed", {
      requestId,
      invitationId,
      error: errorMessage(error),
    });
    return Response.json(
      { error: "No se pudo entregar la invitación.", requestId },
      { status: 502, headers },
    );
  }
});
