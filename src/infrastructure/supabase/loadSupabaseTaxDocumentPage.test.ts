import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { loadSupabaseTaxDocumentPage } from "./loadSupabaseTaxDocumentPage";

describe("loadSupabaseTaxDocumentPage", () => {
  it("acota el tamaño y entrega el cursor al RPC autoritativo", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { items: [], hasMore: false, nextCursor: null },
      error: null,
    });
    const page = await loadSupabaseTaxDocumentPage(
      { rpc } as unknown as SupabaseClient,
      {
        pageSize: 500,
        cursor: {
          createdAt: "2026-07-30T12:00:00.000Z",
          id: "11111111-1111-4111-8111-111111111111",
        },
      },
    );

    expect(page).toEqual({ items: [], hasMore: false, nextCursor: undefined });
    expect(rpc).toHaveBeenCalledWith("tax_document_page_v1", {
      cursor_created_at: "2026-07-30T12:00:00.000Z",
      cursor_id: "11111111-1111-4111-8111-111111111111",
      page_size: 100,
    });
  });

  it("convierte fallos internos en errores seguros", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { code: "XX000", message: "private_table leaked" },
    });
    await expect(loadSupabaseTaxDocumentPage(
      { rpc } as unknown as SupabaseClient,
      {},
    )).rejects.toMatchObject({
      code: "OPERATION_FAILED",
      safeMessage: "No se pudo consultar la bandeja tributaria.",
    });
  });
});
