import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkspaceSearchResult } from "../../domain/models";
import { throwIfSupabaseError } from "./publicSupabaseError";

export async function loadSupabaseWorkspaceSearch(
  client: SupabaseClient,
  query: string,
): Promise<WorkspaceSearchResult[]> {
  const { data, error } = await client.rpc("global_workspace_search", {
    search_text: query,
    result_limit: 30,
  });
  throwIfSupabaseError(error, "No se pudo completar la búsqueda.");
  if (!Array.isArray(data)) throw new Error("La búsqueda no tiene un formato válido.");
  return data.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("La búsqueda no tiene un formato válido.");
    }
    const item = value as Record<string, unknown>;
    return {
      key: String(item.key),
      kind: item.kind as WorkspaceSearchResult["kind"],
      title: String(item.title),
      detail: String(item.detail),
      occurredAt: item.occurredAt == null ? undefined : String(item.occurredAt),
    };
  });
}
