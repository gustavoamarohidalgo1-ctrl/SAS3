import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";

function responseHeaders(request: Request) {
  const configuredOrigin = Deno.env.get("PORTAL_ALLOWED_ORIGIN") ?? "";
  const requestOrigin = request.headers.get("origin") ?? "";
  return {
    ...(configuredOrigin && requestOrigin === configuredOrigin
      ? { "Access-Control-Allow-Origin": configuredOrigin }
      : {}),
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Cache-Control": "no-store, max-age=0",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  };
}

async function sha256Hex(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const headers = responseHeaders(request);
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  const url = new URL(request.url);
  const route = url.pathname.split("/").filter(Boolean).at(-1);
  const client = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabaseSecretKey(),
    { auth: { persistSession: false } },
  );

  try {
    if (request.method === "POST" && route === "exchange") {
      if (Number(request.headers.get("content-length") ?? "0") > 1_024) {
        return Response.json(
          { error: "El cuerpo excede el límite.", requestId },
          { status: 413, headers },
        );
      }
      const body = await request.json().catch(() => null) as {
        token?: unknown;
      } | null;
      const token = typeof body?.token === "string" ? body.token : "";
      const forwarded =
        request.headers.get("cf-connecting-ip") ??
        request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
        "unknown";
      const fingerprint = await sha256Hex(
        `${forwarded}|${request.headers.get("user-agent") ?? "unknown"}`,
      );
      const { data, error } = await client.rpc("exchange_payment_link", {
        raw_token: token,
        fingerprint_hash: fingerprint,
      });
      if ((data as { rateLimited?: boolean } | null)?.rateLimited) {
        return Response.json({ error: "Demasiados intentos.", requestId }, {
          status: 429,
          headers,
        });
      }
      if (error) throw error;
      if (!data) {
        return Response.json(
          { error: "El enlace no existe, expiró o ya fue utilizado.", requestId },
          { status: 404, headers },
        );
      }
      logEvent("info", "customer_portal.link_exchanged", { requestId });
      return Response.json({ ...data, requestId }, { status: 200, headers });
    }

    if (request.method === "GET" && route === "statement") {
      const authorization = request.headers.get("authorization") ?? "";
      const session = authorization.startsWith("Portal ")
        ? authorization.slice("Portal ".length)
        : "";
      const { data, error } = await client.rpc("resolve_portal_session", {
        raw_session: session,
      });
      if (error) throw error;
      if (!data) {
        return Response.json(
          { error: "La sesión no existe o expiró.", requestId },
          { status: 401, headers },
        );
      }
      return Response.json({ ...data, requestId }, { status: 200, headers });
    }

    return Response.json({ error: "Ruta no encontrada.", requestId }, {
      status: 404,
      headers,
    });
  } catch (error) {
    logEvent("error", "customer_portal.failed", {
      requestId,
      error: errorMessage(error),
    });
    return Response.json(
      { error: "No se pudo procesar el portal.", requestId },
      { status: 500, headers },
    );
  }
});
