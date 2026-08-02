import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { SupabaseCommercialCommandGateway } from
  "./SupabaseCommercialCommandGateway";

function createGateway(error: Error | null = null) {
  const rpc = vi.fn().mockResolvedValue({ data: {}, error });
  const invoke = vi.fn().mockResolvedValue({
    data: { url: "https://example.test/file", fileName: "file.json" },
    error,
  });
  return {
    rpc,
    gateway: new SupabaseCommercialCommandGateway({
      rpc,
      functions: { invoke },
    } as unknown as SupabaseClient),
  };
}

describe("SupabaseCommercialCommandGateway", () => {
  it("encapsula todos los comandos comerciales y sus valores opcionales", async () => {
    const { gateway, rpc } = createGateway();
    await gateway.createSalesOrder({
      commandId: "command-create",
      clientId: "client-1",
      number: "PED-1",
      amount: 100,
      currency: "PEN",
    });
    await gateway.reviewSalesOrder({
      commandId: "command-review",
      orderId: "order-1",
      decision: "approve",
      rationale: "Crédito y sustento verificados.",
    });
    await gateway.transitionSalesOrder({
      commandId: "command-transition",
      orderId: "order-1",
      transition: "cancel",
      rationale: "Cancelación sustentada por administración.",
    });
    await gateway.assignClientSalesperson({
      commandId: "command-assignment",
      clientId: "client-1",
    });
    await gateway.saveMessageTemplateDraft(
      "recordatorio", "es_PE", "UTILITY", "Hola {{cliente}}.",
      "command-template-save",
    );
    await gateway.submitMessageTemplate(
      "template-1",
      "command-template-submit",
    );
    await gateway.setNotificationState("invoice:1", "read");
    await gateway.cancelPortfolioImport("job-1", "Archivo equivocado.");
    await gateway.requestSecureDocument(
      "client-1", undefined, "statement", "command-document",
    );
    await expect(gateway.downloadSecureDocument("document-1"))
      .resolves.toMatchObject({ fileName: "file.json" });

    expect(rpc).toHaveBeenCalledWith("transition_sales_order",
      expect.objectContaining({ requested_invoice_id: null }));
    expect(rpc).toHaveBeenCalledWith("execute_commercial_command",
      expect.objectContaining({
        requested_payload: expect.objectContaining({ salespersonId: null }),
      }));
    expect(rpc).toHaveBeenCalledWith("set_workspace_notification_state",
      expect.objectContaining({ snoozed_until: null }));
  });

  it("propaga un rechazo autoritativo como error seguro", async () => {
    const { gateway } = createGateway(new Error("internal detail"));
    await expect(gateway.cancelPortfolioImport("job-1", "motivo"))
      .rejects.toThrow("No se pudo cancelar la importación.");
  });
});
