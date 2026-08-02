import type { SupabaseClient } from "@supabase/supabase-js";

export function subscribeToWorkspaceChanges(
  client: SupabaseClient,
  organizationId: string,
  onChange: (table?: string) => void,
) {
  const channel = client
    .channel(`organization:${organizationId}`, {
      config: { private: true },
    })
    .on("broadcast", { event: "*" }, ({ payload }) => {
      const table =
        payload && typeof payload === "object" && "table" in payload
          ? String(payload.table)
          : undefined;
      onChange(table);
    });
  channel.subscribe();
  return () => {
    void client.removeChannel(channel);
  };
}
