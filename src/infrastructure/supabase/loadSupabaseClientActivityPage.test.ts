import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { loadSupabaseClientActivityPage } from "./loadSupabaseClientActivityPage";

describe("loadSupabaseClientActivityPage", () => {
  it("consulta el historial mediante un cursor acotado", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { items: [], hasMore: false, nextCursor: null },
      error: null,
    });
    const page = await loadSupabaseClientActivityPage(
      { rpc } as unknown as SupabaseClient,
      {
        clientId: "client-1",
        pageSize: 150,
        cursor: { occurredAt: "2026-07-30T12:00:00Z", key: "event:1" },
      },
    );
    expect(page).toEqual({ items: [], hasMore: false, nextCursor: undefined });
    expect(rpc).toHaveBeenCalledWith("client_activity_page_v2", {
      requested_client_id: "client-1",
      cursor_occurred_at: "2026-07-30T12:00:00Z",
      cursor_key: "event:1",
      page_size: 100,
    });
  });
});
