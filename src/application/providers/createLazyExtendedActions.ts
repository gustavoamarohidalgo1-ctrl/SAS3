import type {
  ExtendedWorkspaceCommandGateway,
  WorkspaceData,
} from "../../domain/contracts/WorkspaceGateway";
import type { CurrentUser } from "../../domain/models";
import type { CobraClaroStore } from "./CobraClaroContext";

type Extended = Pick<
  CobraClaroStore,
  | "saveClient"
  | "archiveClient"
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

export function createLazyExtendedActions({
  commandGateway,
  user,
  workspace,
  refreshAfter,
  refreshCommercialAfter,
}: {
  commandGateway: ExtendedWorkspaceCommandGateway;
  user: CurrentUser | null;
  workspace: WorkspaceData | null;
  refreshAfter: <T>(action: () => Promise<T>) => Promise<T>;
  refreshCommercialAfter: <T>(action: () => Promise<T>) => Promise<T>;
}): Extended {
  const load = async () =>
    (await import("../workspace/supabaseExtendedActions"))
      .createExtendedActions({
        commandGateway,
        user,
        workspace,
        createId: () => crypto.randomUUID(),
      });
  return {
    saveClient: (...args) =>
      refreshAfter(async () => (await load()).saveClient(...args)),
    archiveClient: (...args) =>
      refreshAfter(async () => (await load()).archiveClient(...args)),
    recordWhatsappConsent: async (...args) =>
      (await load()).recordWhatsappConsent(...args),
    createSalesOrder: (...args) =>
      refreshCommercialAfter(async () =>
        (await load()).createSalesOrder(...args)),
    reviewSalesOrder: (...args) =>
      refreshCommercialAfter(async () =>
        (await load()).reviewSalesOrder(...args)),
    transitionSalesOrder: (...args) =>
      refreshAfter(async () =>
        (await load()).transitionSalesOrder(...args)),
    assignClientSalesperson: (...args) =>
      refreshAfter(async () =>
        (await load()).assignClientSalesperson(...args)),
    inviteMember: (...args) =>
      refreshAfter(async () => (await load()).inviteMember(...args)),
    updateMemberRole: (...args) =>
      refreshAfter(async () => (await load()).updateMemberRole(...args)),
    sendWhatsappMessage: (...args) =>
      refreshAfter(async () => (await load()).sendWhatsappMessage(...args)),
    saveMessageTemplateDraft: (...args) =>
      refreshCommercialAfter(async () =>
        (await load()).saveMessageTemplateDraft(...args)),
    submitMessageTemplate: (...args) =>
      refreshCommercialAfter(async () =>
        (await load()).submitMessageTemplate(...args)),
    setNotificationState: (...args) =>
      refreshCommercialAfter(async () =>
        (await load()).setNotificationState(...args)),
    cancelPortfolioImport: (...args) =>
      refreshCommercialAfter(async () =>
        (await load()).cancelPortfolioImport(...args)),
    createPortalLink: async (...args) =>
      (await load()).createPortalLink(...args),
    requestSecureDocument: (...args) =>
      refreshCommercialAfter(async () =>
        (await load()).requestSecureDocument(...args)),
    downloadSecureDocument: async (...args) =>
      (await load()).downloadSecureDocument(...args),
    cancelInvoice: (...args) =>
      refreshAfter(async () => (await load()).cancelInvoice(...args)),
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
