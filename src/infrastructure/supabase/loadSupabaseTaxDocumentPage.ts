import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  TaxDocumentPage,
  TaxDocumentPageQuery,
} from "../../domain/contracts/WorkspaceGateway";
import { throwIfSupabaseError } from "./publicSupabaseError";
import { mapTaxDocumentPage } from "./SupabaseTaxDocumentMapper";

export async function loadSupabaseTaxDocumentPage(
  client: SupabaseClient,
  query: TaxDocumentPageQuery,
): Promise<TaxDocumentPage> {
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
  const { data, error } = await client.rpc("tax_document_page_v1", {
    cursor_created_at: query.cursor?.createdAt ?? null,
    cursor_id: query.cursor?.id ?? null,
    page_size: pageSize,
  });
  throwIfSupabaseError(error, "No se pudo consultar la bandeja tributaria.");
  return mapTaxDocumentPage(data);
}
