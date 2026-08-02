import { describe, expect, it, vi } from "vitest";
import type {
  ExtendedWorkspaceCommandGateway,
  WorkspaceData,
} from "../../domain/contracts/WorkspaceGateway";
import type { CurrentUser } from "../../domain/models";
import { createExtendedActions } from "./supabaseExtendedActions";

function commandGateway() {
  return {
    saveClient: vi.fn(), archiveClient: vi.fn(),
    recordWhatsappConsent: vi.fn(), createSalesOrder: vi.fn(),
    reviewSalesOrder: vi.fn(), transitionSalesOrder: vi.fn(),
    assignClientSalesperson: vi.fn(), inviteMember: vi.fn(),
    updateMemberRole: vi.fn(), sendWhatsappMessage: vi.fn(),
    saveMessageTemplateDraft: vi.fn(), submitMessageTemplate: vi.fn(),
    setNotificationState: vi.fn(), cancelPortfolioImport: vi.fn(),
    createPortalLink: vi.fn().mockResolvedValue("token"),
    requestSecureDocument: vi.fn(),
    downloadSecureDocument: vi.fn().mockResolvedValue({
      url: "https://example.test/document", fileName: "document.pdf",
      checksumSha256: "a".repeat(64), expiresAt: "2026-08-01",
    }),
    cancelInvoice: vi.fn(), createPrivacyRequest: vi.fn(),
    createPrivacyIncident: vi.fn(),
    loadPrivacyWorkQueue: vi.fn().mockResolvedValue({
      requests: [], incidents: [],
    }),
    updatePrivacyRequest: vi.fn(), updatePrivacyIncident: vi.fn(),
  } as unknown as ExtendedWorkspaceCommandGateway;
}

const user: CurrentUser = {
  id: "owner-1", name: "Owner", email: "owner@example.test",
  role: "owner", organizationName: "Empresa",
};
const workspace = {
  clients: [{
    id: "client-1", name: "Cliente", ruc: "20500000001", contact: "Ana",
    phone: "999999999", creditLimit: 1000, creditCurrency: "PEN",
    salesperson: "Sin asignar", risk: "healthy",
  }],
  messageTemplates: [{
    id: "template-1", name: "recordatorio", language: "es_PE",
    status: "approved",
  }],
} as WorkspaceData;

describe("supabaseExtendedActions", () => {
  it("autoriza y construye todos los comandos extendidos", async () => {
    const gateway = commandGateway();
    let sequence = 0;
    const actions = createExtendedActions({
      commandGateway: gateway,
      user,
      workspace,
      createId: () => `command-${++sequence}`,
    });
    await actions.saveClient(workspace.clients[0]);
    await actions.archiveClient("client-1");
    await actions.recordWhatsappConsent(
      "client-1", true, "written", "evidence-1",
    );
    await actions.createSalesOrder("client-1", "PED-1", 100);
    await actions.reviewSalesOrder(
      "order-1", "approve", "Crédito revisado correctamente.",
    );
    await actions.transitionSalesOrder(
      "order-1", "fulfill", "Factura revisada correctamente.", "invoice-1",
    );
    await actions.assignClientSalesperson("client-1", "sales-1");
    await actions.inviteMember("sales@example.test", "sales");
    await actions.updateMemberRole("sales-1", "collector");
    await actions.sendWhatsappMessage(
      "client-1", "invoice-1", "recordatorio",
    );
    await actions.saveMessageTemplateDraft(
      "recordatorio", "es_PE", "UTILITY", "Hola {{cliente}}",
    );
    await actions.submitMessageTemplate("template-1");
    await actions.setNotificationState("invoice:1", "read");
    await actions.cancelPortfolioImport(
      "job-1", "Archivo equivocado por administración.",
    );
    await expect(actions.createPortalLink("client-1")).resolves.toBe("token");
    await actions.requestSecureDocument(
      "client-1", "invoice-1", "invoice",
    );
    await expect(actions.downloadSecureDocument("document-1"))
      .resolves.toMatchObject({ fileName: "document.pdf" });
    await actions.cancelInvoice(
      "invoice-1", "Documento emitido incorrectamente.",
    );
    await actions.createPrivacyRequest("access", "client-1", "Solicitud");
    await actions.createPrivacyIncident(
      "2026-07-29T10:00:00Z", "Incidente suficientemente detallado.",
    );
    await expect(actions.loadPrivacyWorkQueue()).resolves.toEqual({
      requests: [], incidents: [],
    });
    await actions.updatePrivacyRequest(
      "request-1", "complete", "Solicitud atendida.", "artifact-1",
    );
    await actions.updatePrivacyIncident(
      "incident-1", "contain", { note: "Contenido" },
    );
    expect(gateway.transitionSalesOrder).toHaveBeenCalledWith(
      expect.objectContaining({ commandId: "command-6", invoiceId: "invoice-1" }),
    );
    expect(gateway.downloadSecureDocument).toHaveBeenCalledWith("document-1");
  });

  it("rechaza clientes y plantillas inexistentes", async () => {
    const actions = createExtendedActions({
      commandGateway: commandGateway(), user, workspace, createId: () => "id",
    });
    await expect(actions.createSalesOrder("missing", "PED-1", 1))
      .rejects.toThrow("cliente no existe");
    await expect(actions.sendWhatsappMessage(
      "client-1", undefined, "missing",
    )).rejects.toThrow("plantilla no está aprobada");
  });
});
