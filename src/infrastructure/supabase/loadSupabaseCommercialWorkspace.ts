import type { SupabaseClient } from "@supabase/supabase-js";
import { mapCommercialWorkspace } from "./SupabaseCommercialMapper";
import { throwIfSupabaseError } from "./publicSupabaseError";

export async function loadSupabaseCommercialWorkspace(client: SupabaseClient) {
  const { data, error } = await client.rpc("commercial_workspace_v2");
  throwIfSupabaseError(error, "No se pudo actualizar la operación comercial.");
  return mapCommercialWorkspace(data);
}
