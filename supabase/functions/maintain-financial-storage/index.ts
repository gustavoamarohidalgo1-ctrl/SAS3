import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { requireWorkerSecret } from "../_shared/require-auth.ts";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const rejected = requireWorkerSecret(request, "maintain-financial-storage", requestId);
  if (rejected) return rejected;
  const service = createClient(Deno.env.get("SUPABASE_URL")!, supabaseSecretKey());
  const partitions = await service.rpc("maintain_financial_event_partitions", { years_ahead: 2 });
  const archives = await service.rpc("process_financial_archive_requests", { batch_size: 50 });
  if (partitions.error || archives.error) return Response.json({ ok: false, requestId,
    error: "No se pudo mantener el almacenamiento financiero." }, { status: 500 });
  return Response.json({ ok: true, requestId, partitionsCreated: Number(partitions.data ?? 0),
    archiveRequestsProcessed: Number(archives.data ?? 0) });
});
