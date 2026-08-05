import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";
import { createPaymentIntent } from "../_shared/payment-providers.ts";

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

type PortalClient = ReturnType<typeof createClient>;
type PortalHeaders = ReturnType<typeof responseHeaders>;

async function exchangeLink(request: Request, client: PortalClient,
headers: PortalHeaders, requestId: string) {
  if (Number(request.headers.get("content-length") ?? "0") > 1_024) {
    return Response.json({ error: "El cuerpo excede el límite.", requestId },
      { status: 413, headers });
  }
  const body = await request.json().catch(() => null) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token : "";
  const forwarded = request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const fingerprint = await sha256Hex(
    `${forwarded}|${request.headers.get("user-agent") ?? "unknown"}`,
  );
  const { data, error } = await client.rpc("exchange_payment_link", {
    raw_token: token, fingerprint_hash: fingerprint,
  });
  if ((data as { rateLimited?: boolean } | null)?.rateLimited) {
    return Response.json({ error: "Demasiados intentos.", requestId }, { status: 429, headers });
  }
  if (error) throw error;
  if (!data) return Response.json(
    { error: "El enlace no existe, expiró o ya fue utilizado.", requestId },
    { status: 404, headers },
  );
  logEvent("info", "customer_portal.link_exchanged", { requestId });
  return Response.json({ ...data, requestId }, { status: 200, headers });
}

function portalSession(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  return authorization.startsWith("Portal ") ? authorization.slice("Portal ".length) : "";
}

async function loadStatement(request: Request, client: PortalClient,
headers: PortalHeaders, requestId: string) {
  const { data, error } = await client.rpc("resolve_portal_session", {
    raw_session: portalSession(request),
  });
  if (error) throw error;
  if (!data) return Response.json({ error: "La sesión no existe o expiró.", requestId },
    { status: 401, headers });
  return Response.json({ ...data, requestId }, { status: 200, headers });
}

async function createPortalPayment(request: Request, client: PortalClient,
headers: PortalHeaders, requestId: string) {
  const body = await request.json().catch(() => ({})) as {
    invoiceId?: unknown; commandId?: unknown; returnUrl?: unknown;
  };
  if (typeof body.invoiceId !== "string" || typeof body.commandId !== "string"
      || typeof body.returnUrl !== "string") {
    return Response.json({ error: "Solicitud inválida.", requestId }, { status: 400, headers });
  }
  const prepared = await client.rpc("prepare_portal_payment_intent", {
    raw_session: portalSession(request), requested_invoice_id: body.invoiceId,
    requested_idempotency_key: body.commandId,
  });
  if (prepared.error) throw prepared.error;
  const intent = prepared.data as { intentId: string; organizationId: string;
    providerKey: string; amount: number; currency: string; checkoutUrl?: string | null };
  if (intent.checkoutUrl) return Response.json(
    { checkoutUrl: intent.checkoutUrl, duplicate: true, requestId }, { headers },
  );
  const circuit = await client.from("provider_circuit_breakers").select("state,retry_after")
    .eq("organization_id", intent.organizationId).eq("provider_key", intent.providerKey)
    .maybeSingle();
  if (circuit.error) throw circuit.error;
  if (circuit.data?.state === "open" && circuit.data.retry_after
      && new Date(circuit.data.retry_after).getTime() > Date.now()) {
    return Response.json({ error: "La pasarela está temporalmente protegida; reintenta luego.", requestId },
      { status: 503, headers });
  }
  let created;
  try {
    created = await createPaymentIntent({ organizationId: intent.organizationId,
      providerKey: intent.providerKey, idempotencyKey: body.commandId,
      amount: Number(intent.amount), currency: intent.currency,
      description: `Pago de factura ${body.invoiceId}`, returnUrl: body.returnUrl });
    await client.rpc("record_payment_provider_outcome", { requested_organization_id: intent.organizationId,
      requested_provider_key: intent.providerKey, requested_success: true });
  } catch (error) {
    await client.rpc("record_payment_provider_outcome", { requested_organization_id: intent.organizationId,
      requested_provider_key: intent.providerKey, requested_success: false,
      requested_error_code: error instanceof Error ? error.message.slice(0, 120) : "portal_intent_failed" });
    throw error;
  }
  const persisted = await client.from("payment_intents").update({
    provider_intent_id: created.providerIntentId, checkout_url: created.checkoutUrl,
    status: created.status, expires_at: created.expiresAt, updated_at: new Date().toISOString(),
  }).eq("id", intent.intentId).eq("organization_id", intent.organizationId);
  if (persisted.error) throw persisted.error;
  return Response.json({ checkoutUrl: created.checkoutUrl, duplicate: false, requestId },
    { status: 201, headers });
}

async function createPortalPaymentPlan(request: Request, client: PortalClient,
headers: PortalHeaders, requestId: string) {
  if (Number(request.headers.get("content-length") ?? "0") > 8_192) {
    return Response.json({ error: "El cuerpo excede el límite.", requestId },
      { status: 413, headers });
  }
  const body = await request.json().catch(() => null) as {
    invoiceIds?: unknown; installmentCount?: unknown; firstDueOn?: unknown;
    note?: unknown; commandId?: unknown;
  } | null;
  const rawInvoiceIds = body?.invoiceIds;
  const invoiceIds = Array.isArray(rawInvoiceIds)
    ? rawInvoiceIds.filter((value): value is string => typeof value === "string") : [];
  if (!body || !Array.isArray(rawInvoiceIds) || invoiceIds.length !== rawInvoiceIds.length || invoiceIds.length < 1
      || invoiceIds.length > 20 || !Number.isInteger(body.installmentCount)
      || Number(body.installmentCount) < 2 || Number(body.installmentCount) > 12
      || typeof body.firstDueOn !== "string" || typeof body.commandId !== "string"
      || (body.note != null && typeof body.note !== "string")) {
    return Response.json({ error: "Solicitud de plan inválida.", requestId },
      { status: 400, headers });
  }
  const result = await client.rpc("submit_portal_payment_plan", {
    raw_session: portalSession(request), requested_invoice_ids: invoiceIds,
    requested_installment_count: body.installmentCount,
    requested_first_due_on: body.firstDueOn,
    requested_note: body.note ?? "",
    requested_idempotency_key: body.commandId,
  });
  if (result.error) throw result.error;
  return Response.json({ ...(result.data as Record<string, unknown>), requestId },
    { status: 202, headers });
}

async function submitPortalEvidence(request: Request, client: PortalClient,
headers: PortalHeaders, requestId: string) {
  if (Number(request.headers.get("content-length") ?? "0") > 4_096) {
    return Response.json({ error: "El cuerpo excede el límite.", requestId },
      { status: 413, headers });
  }
  const body = await request.json().catch(() => null) as {
    invoiceId?: unknown; evidenceType?: unknown; objectReference?: unknown; sha256?: unknown;
  } | null;
  if (typeof body?.invoiceId !== "string" || typeof body.evidenceType !== "string"
      || typeof body.objectReference !== "string" || typeof body.sha256 !== "string"
      || !/^[0-9a-f]{64}$/u.test(body.sha256)) {
    return Response.json({ error: "Evidencia inválida.", requestId }, { status: 400, headers });
  }
  const result = await client.rpc("submit_portal_evidence", {
    raw_session: portalSession(request), requested_invoice_id: body.invoiceId,
    requested_type: body.evidenceType, requested_object_reference: body.objectReference,
    requested_sha256: body.sha256,
  });
  if (result.error) throw result.error;
  return Response.json({ evidenceId: result.data, requestId }, { status: 202, headers });
}

async function submitPortalFeedback(request: Request, client: PortalClient,
headers: PortalHeaders, requestId: string) {
  if (Number(request.headers.get("content-length") ?? "0") > 2_048) {
    return Response.json({ error: "El cuerpo excede el límite.", requestId }, { status: 413, headers });
  }
  const body = await request.json().catch(() => null) as {
    interactionReference?: unknown; score?: unknown; frictionReasons?: unknown; comment?: unknown;
  } | null;
  const reasons = Array.isArray(body?.frictionReasons)
    ? body.frictionReasons.filter((value): value is string => typeof value === "string") : [];
  if (!body || typeof body.interactionReference !== "string" || !Number.isInteger(body.score)
      || Number(body.score) < 1 || Number(body.score) > 5 || !Array.isArray(body.frictionReasons)
      || reasons.length !== body.frictionReasons.length || reasons.length > 8
      || (body.comment != null && typeof body.comment !== "string")) {
    return Response.json({ error: "Feedback inválido.", requestId }, { status: 400, headers });
  }
  const result = await client.rpc("submit_portal_experience_feedback", {
    raw_session: portalSession(request), requested_interaction_reference: body.interactionReference,
    requested_score: body.score, requested_friction_reasons: reasons, requested_comment: body.comment ?? null,
  });
  if (result.error) throw result.error;
  return Response.json({ feedbackId: result.data, requestId }, { status: 202, headers });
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
    if (request.method === "POST" && route === "exchange")
      return await exchangeLink(request, client, headers, requestId);
    if (request.method === "GET" && route === "statement")
      return await loadStatement(request, client, headers, requestId);
    if (request.method === "POST" && route === "pay")
      return await createPortalPayment(request, client, headers, requestId);
    if (request.method === "POST" && route === "plan")
      return await createPortalPaymentPlan(request, client, headers, requestId);
    if (request.method === "POST" && route === "evidence")
      return await submitPortalEvidence(request, client, headers, requestId);
    if (request.method === "POST" && route === "feedback")
      return await submitPortalFeedback(request, client, headers, requestId);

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
