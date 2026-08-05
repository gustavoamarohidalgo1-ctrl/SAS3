import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { fetchProviderSettlements } from "../_shared/payment-providers.ts";
import { requireWorkerSecret } from "../_shared/require-auth.ts";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const rejected = requireWorkerSecret(request, "process-payment-settlements", requestId);
  if (rejected) return rejected;
  const service = createClient(Deno.env.get("SUPABASE_URL")!, supabaseSecretKey());
  const organizations = await service.from("organizations")
    .select("id,payment_provider_key").eq("online_payments_enabled", true)
    .not("payment_provider_key", "is", null);
  if (organizations.error) return Response.json({ ok: false, requestId }, { status: 500 });
  let imported = 0; let failed = 0;
  for (const organization of organizations.data ?? []) {
    const providerKey = organization.payment_provider_key as string;
    try {
      const latest = await service.from("payment_settlements").select("settled_at")
        .eq("organization_id", organization.id).eq("provider_key", providerKey)
        .order("settled_at", { ascending: false }).limit(1).maybeSingle();
      if (latest.error) throw latest.error;
      const settlements = await fetchProviderSettlements({ organizationId: organization.id,
        providerKey, since: latest.data?.settled_at ?? new Date(Date.now() - 86_400_000).toISOString() });
      for (const settlement of settlements) {
        const result = await service.rpc("ingest_payment_settlement", {
          requested_organization_id: organization.id, requested_payload: settlement });
        if (result.error) throw result.error;
        imported += 1;
      }
      await service.rpc("record_payment_provider_outcome", { requested_organization_id: organization.id,
        requested_provider_key: providerKey, requested_success: true });
    } catch (error) {
      failed += 1;
      await service.rpc("record_payment_provider_outcome", { requested_organization_id: organization.id,
        requested_provider_key: providerKey, requested_success: false,
        requested_error_code: error instanceof Error ? error.message.slice(0, 120) : "settlement_failed" });
    }
  }
  return Response.json({ ok: failed === 0, requestId, imported, failed }, { status: failed ? 207 : 200 });
});
