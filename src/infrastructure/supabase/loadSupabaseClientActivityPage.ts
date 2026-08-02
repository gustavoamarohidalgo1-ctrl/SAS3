import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ClientActivityPage,
  ClientActivityPageQuery,
} from "../../domain/contracts/WorkspaceGateway";
import { mapClientActivityPageResponse } from "./SupabaseClientActivityMapper";
import { throwIfSupabaseError } from "./publicSupabaseError";

export async function loadSupabaseClientActivityPage(
  client: SupabaseClient,
  query: ClientActivityPageQuery,
): Promise<ClientActivityPage> {
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
  const { data, error } = await client.rpc("client_activity_page_v2", {
    requested_client_id: query.clientId,
    cursor_occurred_at: query.cursor?.occurredAt ?? null,
    cursor_key: query.cursor?.key ?? null,
    page_size: pageSize,
  });
  throwIfSupabaseError(error, "No se pudo consultar el historial.");
  return mapClientActivityPageResponse(data);
}
