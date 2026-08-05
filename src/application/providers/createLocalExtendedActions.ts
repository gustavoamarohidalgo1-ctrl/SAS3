import type { Dispatch, SetStateAction } from "react";
import type { CobraClaroSnapshot } from "../../domain/contracts/CobraClaroRepository";
import type { CurrentUser } from "../../domain/models";
import type { CobraClaroStore } from "./CobraClaroContext";

type ExtendedActions = Pick<
  CobraClaroStore,
  | "loadMfaStatus"
  | "beginTotpEnrollment"
  | "verifyTotp"
  | "login"
  | "logout"
  | "terminateOtherSessions"
  | "recordWhatsappConsent"
  | "createSalesOrder"
  | "reviewSalesOrder"
  | "transitionSalesOrder"
  | "assignClientSalesperson"
  | "inviteMember"
  | "updateMemberRole"
  | "sendWhatsappMessage"
  | "saveMessageTemplateDraft"
  | "submitMessageTemplate"
  | "setNotificationState"
  | "cancelPortfolioImport"
  | "createPortalLink"
  | "requestSecureDocument"
  | "downloadSecureDocument"
  | "cancelInvoice"
  | "createPrivacyRequest"
  | "createPrivacyIncident"
  | "loadPrivacyWorkQueue"
  | "updatePrivacyRequest"
  | "updatePrivacyIncident"
>;

export function createLocalExtendedActions({
  state,
  setState,
  setUser,
}: {
  state: CobraClaroSnapshot;
  setState: Dispatch<SetStateAction<CobraClaroSnapshot>>;
  setUser: Dispatch<SetStateAction<CurrentUser | null>>;
}): ExtendedActions {
  return {
    async loadMfaStatus() {
      return { currentLevel: "aal2", nextLevel: "aal2", verifiedTotpFactors: [] };
    },
    async beginTotpEnrollment() {
      throw new Error("MFA requiere el runtime autoritativo.");
    },
    async verifyTotp() {
      throw new Error("MFA requiere el runtime autoritativo.");
    },
    async login(email) {
      setUser({
        id: "demo-owner",
        name: "Gustavo R.",
        email,
        role: "owner",
        organizationName: "Distribuidora Sur",
      });
    },
    async logout() {
      setUser(null);
    },
    async terminateOtherSessions() {
      throw new Error("El cierre remoto requiere el runtime autoritativo.");
    },
    async recordWhatsappConsent() {
      throw new Error("El consentimiento auditable requiere Supabase.");
    },
    async createSalesOrder() {
      throw new Error("Los pedidos requieren el runtime autoritativo.");
    },
    async reviewSalesOrder() {
      throw new Error("Las aprobaciones requieren el runtime autoritativo.");
    },
    async transitionSalesOrder() {
      throw new Error("El cierre de pedidos requiere el runtime autoritativo.");
    },
    async assignClientSalesperson() {
      throw new Error("Las asignaciones requieren el runtime autoritativo.");
    },
    async inviteMember() {
      throw new Error("Las invitaciones requieren el runtime autoritativo.");
    },
    async updateMemberRole() {
      throw new Error("Los roles requieren el runtime autoritativo.");
    },
    async sendWhatsappMessage() {
      throw new Error("WhatsApp requiere una conexión autoritativa.");
    },
    async saveMessageTemplateDraft() {
      throw new Error("Las plantillas requieren el runtime autoritativo.");
    },
    async submitMessageTemplate() {
      throw new Error("El envío de plantillas requiere el runtime autoritativo.");
    },
    async setNotificationState() {
      throw new Error("Las notificaciones requieren el runtime autoritativo.");
    },
    async cancelPortfolioImport() {
      throw new Error("Las importaciones en cola requieren Supabase.");
    },
    async createPortalLink() {
      throw new Error("Los enlaces seguros requieren el runtime autoritativo.");
    },
    async requestSecureDocument() {
      throw new Error("Los documentos seguros requieren Supabase Storage.");
    },
    async downloadSecureDocument() {
      throw new Error("Las descargas seguras requieren Supabase Storage.");
    },
    async cancelInvoice(invoiceId, reason) {
      if (reason.trim().length < 3) throw new Error("Explica el motivo de la anulación.");
      if (state.payments.some((payment) => payment.invoiceId === invoiceId)) {
        throw new Error("Una factura con pagos requiere una reversión.");
      }
      setState((current) => ({
        ...current,
        invoices: current.invoices.map((invoice) =>
          invoice.id === invoiceId
            ? { ...invoice, status: "cancelled", outstandingAmount: 0 }
            : invoice,
        ),
      }));
    },
    async createPrivacyRequest() {
      throw new Error(
        "Las solicitudes de privacidad requieren el runtime autoritativo.",
      );
    },
    async createPrivacyIncident() {
      throw new Error(
        "Los incidentes de privacidad requieren el runtime autoritativo.",
      );
    },
    async loadPrivacyWorkQueue() {
      return { requests: [], incidents: [] };
    },
    async updatePrivacyRequest() {
      throw new Error("El flujo de privacidad requiere Supabase.");
    },
    async updatePrivacyIncident() {
      throw new Error("El flujo de incidentes requiere Supabase.");
    },
  };
}
