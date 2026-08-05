import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { configuredPaymentCredential } from "../_shared/payment-providers.ts";
import { requireWorkerSecret } from "../_shared/require-auth.ts";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const rejected = requireWorkerSecret(request, "probe-financial-providers", requestId);
  if (rejected) return rejected;
  const service = createClient(Deno.env.get("SUPABASE_URL")!, supabaseSecretKey());
  const organizations = await service.from("organizations").select("id,payment_provider_key")
    .eq("online_payments_enabled", true).not("payment_provider_key", "is", null);
  if (organizations.error) return Response.json({ ok: false, requestId }, { status: 500 });
  let passed = 0; let failed = 0;
  for (const organization of organizations.data ?? []) {
    const providerKey = organization.payment_provider_key as string;
    const started = performance.now(); let status = "failed"; let errorCode: string | null = null;
    const checks: Array<{ name: string; passed: boolean }> = [];
    try {
      const credential = configuredPaymentCredential(organization.id, providerKey);
      const response = await fetch(new URL("/v1/health", credential.baseUrl), {
        headers: { Authorization: `Bearer ${credential.token}` }, signal: AbortSignal.timeout(10_000) });
      checks.push({ name: "https", passed: new URL(credential.baseUrl).protocol === "https:" });
      checks.push({ name: "health", passed: response.ok });
      checks.push({ name: "webhook-secret", passed: credential.webhookSecret.length >= 16 });
      if (!response.ok) throw new Error(`health_${response.status}`);
      status = "passed"; passed += 1;
    } catch (error) {
      errorCode = error instanceof Error ? error.message.slice(0, 120) : "probe_failed";
      failed += 1;
    }
    const latency = Math.round(performance.now() - started);
    await service.rpc("record_financial_probe", { requested_organization_id: organization.id,
      requested_provider_key: providerKey, requested_probe_type: "health", requested_status: status,
      requested_latency_ms: latency, requested_error_code: errorCode });
    await service.rpc("record_payment_provider_outcome", { requested_organization_id: organization.id,
      requested_provider_key: providerKey, requested_success: status === "passed",
      requested_error_code: errorCode });
    const artifact = JSON.stringify(checks);
    await service.from("provider_certification_runs").insert({ organization_id: organization.id,
      provider_key: providerKey, environment: Deno.env.get("PAYMENT_PROVIDER_ENV") === "production"
        ? "production" : "sandbox", status: checks.every((check) => check.passed) ? "passed" : "failed",
      checks, artifact_sha256: await sha256(artifact) });
  }
  return Response.json({ ok: failed === 0, requestId, passed, failed }, { status: failed ? 207 : 200 });
});
