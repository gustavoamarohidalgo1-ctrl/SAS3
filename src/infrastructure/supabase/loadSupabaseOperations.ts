import type { SupabaseClient } from "@supabase/supabase-js";
import { throwIfSupabaseError } from "./publicSupabaseError";
import { mapCommercialWorkspace } from "./SupabaseCommercialMapper";

export async function loadSupabaseOperations(client: SupabaseClient) {
  const [
    collectionTasks,
    invoiceDisputes,
    collectionRules,
    messageEvents,
    whatsappConnections,
    messageTemplates,
    commercial,
  ] = await Promise.all([
    client
      .from("collection_tasks")
      .select(
        "id, invoice_id, rule_id, assigned_to, scheduled_for, title, priority, due_at, completed_at, outcome, created_at",
        { count: "exact" },
      )
      .is("completed_at", null)
      .order("due_at")
      .limit(200),
    client
      .from("invoice_disputes")
      .select(
        "id, invoice_id, assigned_to, reason, category, disputed_amount, due_at, status, resolution, resolved_at, created_at",
        { count: "exact" },
      )
      .neq("status", "resolved")
      .order("created_at", { ascending: false })
      .limit(200),
    client
      .from("collection_rules")
      .select(
        "id, name, offset_days, channel, template_name, active, require_human_approval, version, created_at, updated_at",
      )
      .order("offset_days")
      .limit(100),
    client
      .from("message_events")
      .select(
        "id, client_id, invoice_id, direction, channel, body, template_name, status, sent_at, last_error, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(200),
    client
      .from("whatsapp_connections")
      .select("id, status")
      .eq("status", "active")
      .limit(1),
    client
      .from("message_templates")
      .select("id, name, language, status, category")
      .eq("status", "approved")
      .order("name")
      .limit(100),
    client.rpc("commercial_workspace_v2"),
  ]);
  const error =
    collectionTasks.error ??
    invoiceDisputes.error ??
    collectionRules.error ??
    messageEvents.error ??
    whatsappConnections.error ??
    messageTemplates.error;
  throwIfSupabaseError(
    error ?? commercial.error,
    "No se pudo cargar la operación.",
  );
  return {
    collectionTasks,
    invoiceDisputes,
    collectionRules,
    messageEvents,
    whatsappConnections,
    messageTemplates,
    commercialWorkspace: mapCommercialWorkspace(commercial.data),
  };
}
