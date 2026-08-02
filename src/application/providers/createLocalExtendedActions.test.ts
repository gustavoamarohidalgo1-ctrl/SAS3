import { describe, expect, it, vi } from "vitest";
import type { CobraClaroSnapshot } from
  "../../domain/contracts/CobraClaroRepository";
import { createLocalExtendedActions } from "./createLocalExtendedActions";

const snapshot = {
  invoices: [{
    id: "invoice-1", number: "F001", clientId: "client-1",
    issuedAt: "2026-07-01", dueAt: "2026-08-01", amount: 100,
    outstandingAmount: 100, currency: "PEN", status: "pending",
  }],
  payments: [],
  promises: [],
  evaluations: [],
  processedCommands: [],
  outbox: [],
} satisfies CobraClaroSnapshot;

describe("createLocalExtendedActions", () => {
  it("mantiene explícita la frontera no autoritativa", async () => {
    const setState = vi.fn();
    const setUser = vi.fn();
    const actions = createLocalExtendedActions({
      state: snapshot, setState, setUser,
    });
    await expect(actions.loadMfaStatus()).resolves.toMatchObject({
      currentLevel: "aal2",
    });
    await actions.login("owner@example.test", "ignored");
    await actions.logout();
    const unsupported = [
      () => actions.beginTotpEnrollment("Mi teléfono"),
      () => actions.verifyTotp("factor", "123456"),
      () => actions.recordWhatsappConsent(
        "client", true, "written", "evidence",
      ),
      () => actions.createSalesOrder("client", "PED", 1),
      () => actions.reviewSalesOrder("order", "approve", "rationale"),
      () => actions.transitionSalesOrder("order", "cancel", "rationale"),
      () => actions.assignClientSalesperson("client", "sales"),
      () => actions.inviteMember("sales@example.test", "sales"),
      () => actions.updateMemberRole("sales", "collector"),
      () => actions.sendWhatsappMessage("client", undefined, "template"),
      () => actions.saveMessageTemplateDraft("name", "es_PE", "UTILITY", "body"),
      () => actions.submitMessageTemplate("template"),
      () => actions.setNotificationState("invoice:1", "read"),
      () => actions.cancelPortfolioImport("job", "reason"),
      () => actions.createPortalLink("client"),
      () => actions.requestSecureDocument("client", undefined, "statement"),
      () => actions.downloadSecureDocument("document"),
      () => actions.createPrivacyRequest("access", "client"),
      () => actions.createPrivacyIncident("2026-07-29", "summary"),
      () => actions.updatePrivacyRequest("request", "complete"),
      () => actions.updatePrivacyIncident("incident", "contain", {}),
    ];
    for (const invoke of unsupported) {
      await expect(invoke()).rejects.toThrow();
    }
    await expect(actions.loadPrivacyWorkQueue()).resolves.toEqual({
      requests: [], incidents: [],
    });
    await actions.cancelInvoice(
      "invoice-1", "Documento emitido incorrectamente.",
    );
    expect(setState).toHaveBeenCalledOnce();
    expect(setUser).toHaveBeenCalledTimes(2);
  });
});
