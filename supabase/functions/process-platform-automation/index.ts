import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { requireWorkerSecret } from "../_shared/require-auth.ts";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";
import { errorMessage, logEvent } from "../_shared/observability.ts";

interface DeliveryCredential { baseUrl?: string; token?: string; }
interface DeliveryJob {
  id: string;
  credential_reference: string;
  provider_key: string;
  event_type: string;
  idempotency_key: string;
  payload: Record<string, unknown>;
  payload_sha256: string;
}

function deliveryCredentials(): Record<string, DeliveryCredential> {
  try {
    const parsed = JSON.parse(Deno.env.get("PLATFORM_DELIVERY_CREDENTIALS") ?? "{}") as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, DeliveryCredential>;
  } catch {
    throw new Error("PLATFORM_DELIVERY_CREDENTIALS no contiene JSON válido.");
  }
}

function deliveryUrl(reference: string, configured: Record<string, DeliveryCredential>) {
  const credential = configured[reference];
  if (!credential?.baseUrl || !credential.token || credential.token.length < 16) {
    throw new Error("La credencial administrada del endpoint no está configurada.");
  }
  let url: URL;
  try { url = new URL("/v1/events", credential.baseUrl); }
  catch { throw new Error("La URL administrada del endpoint no es válida."); }
  const forbiddenHost = /^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|::1$|\[::1\]$)/iu;
  if (url.protocol !== "https:" || url.username || url.password || forbiddenHost.test(url.hostname)) {
    throw new Error("El endpoint administrado debe ser HTTPS y público.");
  }
  return { url, token: credential.token };
}

async function deliver(job: DeliveryJob, configured: Record<string, DeliveryCredential>) {
  const destination = deliveryUrl(job.credential_reference, configured);
  const response = await fetch(destination.url, {
    method: "POST",
    redirect: "error",
    headers: {
      Authorization: `Bearer ${destination.token}`,
      "Content-Type": "application/json",
      "Idempotency-Key": job.idempotency_key,
      "X-CobraClaro-Event": job.event_type,
      "X-Content-SHA256": job.payload_sha256,
    },
    body: JSON.stringify(job.payload),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`El endpoint respondió ${response.status}.`);
  return response.status;
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const rejected = requireWorkerSecret(request, "process-platform-automation", requestId);
  if (rejected) return rejected;
  const service = createClient(Deno.env.get("SUPABASE_URL")!, supabaseSecretKey());
  try {
    const automation = await service.rpc("run_platform_automation", { batch_size: 25 });
    if (automation.error) throw automation.error;
    const evolution = await service.rpc("run_enterprise_evolution_automation", { batch_limit: 25 });
    if (evolution.error) throw evolution.error;
    const strategic = await service.rpc("run_strategic_expansion_automation", { batch_limit: 25 });
    if (strategic.error) throw strategic.error;
    const nextEvolution = await service.rpc("run_next_evolution_automation", { batch_limit: 25 });
    if (nextEvolution.error) throw nextEvolution.error;
    const claimed = await service.rpc("claim_integration_delivery_jobs", { batch_size: 20 });
    if (claimed.error) throw claimed.error;
    const jobs = (claimed.data ?? []) as DeliveryJob[];
    const configured = deliveryCredentials();
    let delivered = 0;
    for (const job of jobs) {
      try {
        const status = await deliver(job, configured);
        const completed = await service.rpc("complete_integration_delivery_job", {
          requested_job_id: job.id,
          requested_success: true,
          requested_response_status: status,
        });
        if (completed.error) throw completed.error;
        delivered += 1;
      } catch (error) {
        await service.rpc("complete_integration_delivery_job", {
          requested_job_id: job.id,
          requested_success: false,
          requested_error: errorMessage(error).slice(0, 500),
        });
      }
    }
    logEvent("info", "platform_automation.completed", {
      requestId, claimed: jobs.length, delivered, automation: automation.data,
      evolution: evolution.data,
      strategic: strategic.data,
      nextEvolution: nextEvolution.data,
    });
    return Response.json({ ok: true, requestId, automation: automation.data,
      evolution: evolution.data, strategic: strategic.data, nextEvolution: nextEvolution.data, claimed: jobs.length, delivered });
  } catch (error) {
    logEvent("error", "platform_automation.failed", { requestId, error: errorMessage(error) });
    return Response.json({ ok: false, requestId, error: "platform_automation_failed" },
      { status: 500 });
  }
});
