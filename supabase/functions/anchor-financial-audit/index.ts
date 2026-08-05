import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { requireWorkerSecret } from "../_shared/require-auth.ts";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";

type AuditTip = { organization_id: string; chain_sequence: number; event_hash: string };

function externalConfiguration() {
  const url = Deno.env.get("AUDIT_ANCHOR_URL") ?? "";
  const token = Deno.env.get("AUDIT_ANCHOR_TOKEN") ?? "";
  if (!url.startsWith("https://") || token.length < 16) {
    throw new Error("El servicio HTTPS de anclaje de auditoría no está configurado.");
  }
  return { url, token };
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const rejected = requireWorkerSecret(request, "anchor-financial-audit", requestId);
  if (rejected) return rejected;
  const service = createClient(Deno.env.get("SUPABASE_URL")!, supabaseSecretKey());
  try {
    const configuration = externalConfiguration();
    const slo = await service.rpc("capture_financial_slo_windows");
    if (slo.error) throw slo.error;
    const organizations = await service.from("organizations").select("id");
    if (organizations.error) throw organizations.error;
    let anchored = 0;
    for (const organization of organizations.data ?? []) {
      const tip = await service.from("audit_events")
        .select("organization_id, chain_sequence, event_hash")
        .eq("organization_id", organization.id).not("event_hash", "is", null)
        .order("chain_sequence", { ascending: false }).limit(1).maybeSingle();
      if (tip.error) throw tip.error;
      if (!tip.data) continue;
      const selected = tip.data as AuditTip;
      const existing = await service.from("audit_chain_anchors").select("id")
        .eq("organization_id", selected.organization_id)
        .eq("chain_sequence", selected.chain_sequence).maybeSingle();
      if (existing.error) throw existing.error;
      if (existing.data) continue;
      const response = await fetch(configuration.url, {
        method: "POST",
        headers: { "content-type": "application/json",
          authorization: `Bearer ${configuration.token}`,
          "idempotency-key": `${selected.organization_id}:${selected.chain_sequence}` },
        body: JSON.stringify({ organizationId: selected.organization_id,
          sequence: selected.chain_sequence, rootHash: selected.event_hash }),
      });
      if (!response.ok) throw new Error(`El anclaje externo respondió ${response.status}.`);
      const body = await response.json() as { reference?: unknown };
      if (typeof body.reference !== "string" || body.reference.length < 3) {
        throw new Error("El anclaje externo no devolvió una referencia verificable.");
      }
      const recorded = await service.rpc("record_external_audit_anchor", {
        requested_organization_id: selected.organization_id,
        requested_sequence: selected.chain_sequence,
        requested_root_hash: selected.event_hash,
        requested_external_reference: body.reference,
      });
      if (recorded.error) throw recorded.error;
      anchored += 1;
    }
    return Response.json({ ok: true, requestId, anchored,
      sloWindowsCaptured: Number(slo.data ?? 0) });
  } catch (error) {
    return Response.json({ ok: false, requestId,
      error: error instanceof Error ? error.message : "Falló el anclaje financiero." }, { status: 500 });
  }
});
