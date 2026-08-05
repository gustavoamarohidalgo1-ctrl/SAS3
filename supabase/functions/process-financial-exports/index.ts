import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { requireWorkerSecret } from "../_shared/require-auth.ts";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function csvCell(value: unknown) { return `"${String(value ?? "").replaceAll('"', '""')}"`; }

async function deliverToErp(organizationId: string, erpKey: string, payload: string,
  digest: string, jobId: string) {
  if (erpKey === "download") return;
  let configured: Record<string, Record<string, { baseUrl?: string; token?: string }>>;
  try { configured = JSON.parse(Deno.env.get("ERP_CONNECTOR_CREDENTIALS") ?? "{}"); }
  catch { throw new Error("ERP_CONNECTOR_CREDENTIALS no contiene JSON válido."); }
  const credential = configured[organizationId]?.[erpKey];
  if (!credential?.baseUrl) throw new Error(`El conector ERP ${erpKey} no está configurado.`);
  let url: URL;
  try { url = new URL("/v1/journal-imports", credential.baseUrl); }
  catch { throw new Error(`El conector ERP ${erpKey} no está configurado.`); }
  if (url.protocol !== "https:" || !credential?.token || credential.token.length < 8) {
    throw new Error(`El conector ERP ${erpKey} no está configurado de forma segura.`);
  }
  const response = await fetch(url, { method: "POST", headers: {
    Authorization: `Bearer ${credential.token}`, "Content-Type": "text/csv",
    "Idempotency-Key": jobId, "X-Content-SHA256": digest }, body: payload,
    signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`El conector ERP respondió ${response.status}.`);
}

async function signEvidence(digest: string) {
  const endpoint = Deno.env.get("EVIDENCE_SIGNING_URL") ?? "";
  const token = Deno.env.get("EVIDENCE_SIGNING_TOKEN") ?? "";
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new Error("EVIDENCE_SIGNING_URL no está configurada."); }
  if (url.protocol !== "https:" || token.length < 8) throw new Error("La firma externa no está configurada de forma segura.");
  const response = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`,
    "Content-Type": "application/json" }, body: JSON.stringify({ algorithm: "SHA-256", digest }),
    signal: AbortSignal.timeout(20_000) });
  const result = await response.json().catch(() => null) as { signatureReference?: unknown } | null;
  if (!response.ok || typeof result?.signatureReference !== "string") {
    throw new Error(`El servicio de firma respondió ${response.status}.`);
  }
  return result.signatureReference;
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const rejected = requireWorkerSecret(request, "process-financial-exports", requestId);
  if (rejected) return rejected;
  const service = createClient(Deno.env.get("SUPABASE_URL")!, supabaseSecretKey());
  const claimed = await service.rpc("claim_financial_export_jobs", { batch_size: 10 });
  if (claimed.error) return Response.json({ ok: false, requestId }, { status: 500 });
  const jobs = (claimed.data ?? []) as Array<{ id: string; organization_id: string;
    period_id: string; erp_key: string }>;
  let completed = 0;
  for (const job of jobs) {
    try {
      const period = await service.from("accounting_periods").select("starts_on,ends_on")
        .eq("id", job.period_id).single();
      if (period.error) throw period.error;
      const entries = await service.from("ledger_entries")
        .select("direction,amount,currency,ledger_accounts!inner(code),ledger_transactions!inner(occurred_at,description)")
        .eq("organization_id", job.organization_id)
        .gte("created_at", `${period.data.starts_on}T00:00:00Z`)
        .lt("created_at", `${period.data.ends_on}T23:59:59.999Z`);
      if (entries.error) throw entries.error;
      const mappings = await service.from("erp_account_mappings").select("ledger_account_code,external_account_code")
        .eq("organization_id", job.organization_id).eq("erp_key", job.erp_key);
      if (mappings.error) throw mappings.error;
      const accountMap = new Map((mappings.data ?? []).map((item) =>
        [item.ledger_account_code, item.external_account_code]));
      const header = "fecha,cuenta,descripcion,debe,haber,moneda";
      const rows = (entries.data ?? []).map((entry) => {
        const account = entry.ledger_accounts as unknown as { code: string };
        const transaction = entry.ledger_transactions as unknown as { occurred_at: string; description: string };
        return [transaction.occurred_at, accountMap.get(account.code) ?? account.code,
          transaction.description, entry.direction === "debit" ? entry.amount : 0,
          entry.direction === "credit" ? entry.amount : 0, entry.currency].map(csvCell).join(",");
      });
      const payload = [header, ...rows].join("\n");
      const digest = await sha256(payload);
      await deliverToErp(job.organization_id, job.erp_key, payload, digest, job.id);
      const result = await service.rpc("complete_financial_export_job", { requested_job_id: job.id,
        requested_payload: payload, requested_sha256: digest });
      if (result.error) throw result.error;
      completed += 1;
    } catch (error) {
      await service.rpc("complete_financial_export_job", { requested_job_id: job.id,
        requested_payload: "", requested_sha256: "0".repeat(64),
        requested_error: error instanceof Error ? error.message : "export_failed" });
    }
  }
  const evidenceClaim = await service.rpc("claim_financial_evidence_exports", { batch_size: 5 });
  if (evidenceClaim.error) return Response.json({ ok: false, requestId, completed }, { status: 500 });
  const evidenceExports = (evidenceClaim.data ?? []) as Array<{ id: string;
    organization_id: string; period_id: string }>;
  let evidenceCompleted = 0;
  for (const item of evidenceExports) {
    try {
      const period = await service.from("accounting_periods").select("starts_on,ends_on,ledger_root_hash")
        .eq("id", item.period_id).single();
      if (period.error) throw period.error;
      const events = await service.from("audit_events").select("chain_sequence,event_hash,previous_hash,action,entity_type,entity_id,created_at")
        .eq("organization_id", item.organization_id).gte("created_at", `${period.data.starts_on}T00:00:00Z`)
        .lt("created_at", `${period.data.ends_on}T23:59:59.999Z`).order("chain_sequence");
      if (events.error) throw events.error;
      const payload = JSON.stringify({ schemaVersion: 1, organizationId: item.organization_id,
        period: period.data, auditEvents: events.data ?? [] });
      const digest = await sha256(payload); const signature = await signEvidence(digest);
      const finished = await service.rpc("complete_financial_evidence_export", {
        requested_export_id: item.id, requested_payload: payload, requested_sha256: digest,
        requested_signature_reference: signature });
      if (finished.error) throw finished.error;
      evidenceCompleted += 1;
    } catch (error) {
      await service.rpc("complete_financial_evidence_export", { requested_export_id: item.id,
        requested_payload: "", requested_sha256: "0".repeat(64), requested_signature_reference: "",
        requested_error: error instanceof Error ? error.message : "evidence_export_failed" });
    }
  }
  return Response.json({ ok: true, requestId, claimed: jobs.length, completed,
    evidenceClaimed: evidenceExports.length, evidenceCompleted });
});
