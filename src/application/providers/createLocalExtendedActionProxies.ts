import type { CobraClaroStore } from "./CobraClaroContext";

export type LocalExtendedActions = Pick<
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

// Proxis estables hacia las acciones extendidas de carga perezosa: load() se
// invoca en cada llamada y lee el estado vigente, así el objeto conserva su
// identidad aunque el store local se recalcule (React-free a propósito).
export function createLocalExtendedActionProxies(
  load: () => Promise<LocalExtendedActions>,
): LocalExtendedActions {
  return {
    loadMfaStatus: async (...args) => (await load()).loadMfaStatus(...args),
    beginTotpEnrollment: async (...args) =>
      (await load()).beginTotpEnrollment(...args),
    verifyTotp: async (...args) => (await load()).verifyTotp(...args),
    login: async (...args) => (await load()).login(...args),
    logout: async (...args) => (await load()).logout(...args),
    terminateOtherSessions: async (...args) =>
      (await load()).terminateOtherSessions(...args),
    recordWhatsappConsent: async (...args) =>
      (await load()).recordWhatsappConsent(...args),
    createSalesOrder: async (...args) =>
      (await load()).createSalesOrder(...args),
    reviewSalesOrder: async (...args) =>
      (await load()).reviewSalesOrder(...args),
    transitionSalesOrder: async (...args) =>
      (await load()).transitionSalesOrder(...args),
    assignClientSalesperson: async (...args) =>
      (await load()).assignClientSalesperson(...args),
    inviteMember: async (...args) => (await load()).inviteMember(...args),
    updateMemberRole: async (...args) =>
      (await load()).updateMemberRole(...args),
    sendWhatsappMessage: async (...args) =>
      (await load()).sendWhatsappMessage(...args),
    saveMessageTemplateDraft: async (...args) =>
      (await load()).saveMessageTemplateDraft(...args),
    submitMessageTemplate: async (...args) =>
      (await load()).submitMessageTemplate(...args),
    setNotificationState: async (...args) =>
      (await load()).setNotificationState(...args),
    cancelPortfolioImport: async (...args) =>
      (await load()).cancelPortfolioImport(...args),
    createPortalLink: async (...args) =>
      (await load()).createPortalLink(...args),
    requestSecureDocument: async (...args) =>
      (await load()).requestSecureDocument(...args),
    downloadSecureDocument: async (...args) =>
      (await load()).downloadSecureDocument(...args),
    cancelInvoice: async (...args) => (await load()).cancelInvoice(...args),
    createPrivacyRequest: async (...args) =>
      (await load()).createPrivacyRequest(...args),
    createPrivacyIncident: async (...args) =>
      (await load()).createPrivacyIncident(...args),
    loadPrivacyWorkQueue: async (...args) =>
      (await load()).loadPrivacyWorkQueue(...args),
    updatePrivacyRequest: async (...args) =>
      (await load()).updatePrivacyRequest(...args),
    updatePrivacyIncident: async (...args) =>
      (await load()).updatePrivacyIncident(...args),
  };
}
