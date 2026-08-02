import type {
  ExtendedWorkspaceCommandGateway,
  WorkspaceData,
} from "../../domain/contracts/WorkspaceGateway";
import type { CurrentUser } from "../../domain/models";
import { authorize } from "../../modules/identity/domain/permissions";
import type { CobraClaroStore } from "../providers/CobraClaroContext";
import { emitActivation } from "./activationTelemetry";

type ExtendedActions = Pick<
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

export function createExtendedActions({
  commandGateway,
  user,
  workspace,
  createId,
}: {
  commandGateway: ExtendedWorkspaceCommandGateway;
  user: CurrentUser | null;
  workspace: WorkspaceData | null;
  createId: () => string;
}): ExtendedActions {
  const requireWorkspace = (): WorkspaceData => {
    if (!workspace) throw new Error("El espacio de trabajo no está cargado.");
    return workspace;
  };
  return {
    async saveClient(client) {
      authorize(user, "client:manage");
      requireWorkspace();
      const commandId = createId();
      await commandGateway.saveClient({
        commandId,
        clientId: client.id,
        name: client.name,
        taxId: client.ruc || undefined,
        contactName: client.contact || undefined,
        phone: client.phone || undefined,
        email: client.email || undefined,
        creditLimit: client.creditLimit,
        currency: client.creditCurrency,
        doNotContact: client.doNotContact ?? false,
      });
      if (!client.id) emitActivation("client.created", commandId);
    },
    async archiveClient(clientId) {
      authorize(user, "client:manage");
      requireWorkspace();
      await commandGateway.archiveClient({ commandId: createId(), clientId });
    },
    async recordWhatsappConsent(clientId, granted, source, evidenceRef) {
      authorize(user, "client:manage");
      requireWorkspace();
      await commandGateway.recordWhatsappConsent({
        commandId: createId(),
        clientId,
        granted,
        source,
        evidenceRef,
      });
    },
    async createSalesOrder(clientId, number, amount) {
      authorize(user, "credit:evaluate");
      const current = requireWorkspace();
      const client = current.clients.find((item) => item.id === clientId);
      if (!client) throw new Error("El cliente no existe.");
      await commandGateway.createSalesOrder({
        commandId: createId(),
        clientId,
        number,
        amount,
        currency: client.creditCurrency,
      });
    },
    async reviewSalesOrder(orderId, decision, rationale) {
      authorize(user, "client:manage");
      requireWorkspace();
      await commandGateway.reviewSalesOrder({
        commandId: createId(),
        orderId,
        decision,
        rationale,
      });
    },
    async transitionSalesOrder(orderId, transition, rationale, invoiceId) {
      authorize(user, "client:manage");
      requireWorkspace();
      await commandGateway.transitionSalesOrder({
        commandId: createId(), orderId, transition, rationale, invoiceId,
      });
    },
    async assignClientSalesperson(clientId, salespersonId) {
      authorize(user, "client:manage");
      requireWorkspace();
      await commandGateway.assignClientSalesperson({
        commandId: createId(),
        clientId,
        salespersonId,
      });
    },
    async inviteMember(email, role) {
      authorize(user, "team:manage");
      requireWorkspace();
      await commandGateway.inviteMember({ commandId: createId(), email, role });
    },
    async updateMemberRole(memberId, role) {
      authorize(user, "team:manage");
      requireWorkspace();
      await commandGateway.updateMemberRole({
        commandId: createId(),
        memberId,
        role,
      });
    },
    async sendWhatsappMessage(clientId, invoiceId, templateName) {
      authorize(user, "message:send");
      const currentWorkspace = requireWorkspace();
      const template = currentWorkspace.messageTemplates.find(
        (candidate) => candidate.name === templateName,
      );
      if (!template) throw new Error("La plantilla no está aprobada.");
      await commandGateway.sendWhatsappMessage({
        commandId: createId(),
        clientId,
        invoiceId,
        templateName,
        language: template.language,
      });
    },
    async saveMessageTemplateDraft(name, language, category, body) {
      authorize(user, "team:manage");
      requireWorkspace();
      await commandGateway.saveMessageTemplateDraft(
        name, language, category, body, createId(),
      );
    },
    async submitMessageTemplate(templateId) {
      authorize(user, "team:manage");
      requireWorkspace();
      await commandGateway.submitMessageTemplate(templateId, createId());
    },
    async setNotificationState(notificationId, action, snoozedUntil) {
      requireWorkspace();
      await commandGateway.setNotificationState(
        notificationId, action, snoozedUntil,
      );
    },
    async cancelPortfolioImport(jobId, reason) {
      authorize(user, "team:manage");
      requireWorkspace();
      await commandGateway.cancelPortfolioImport(jobId, reason);
    },
    async createPortalLink(clientId) {
      authorize(user, "operations:manage");
      requireWorkspace();
      return commandGateway.createPortalLink({
        clientId,
        expiresInHours: 168,
      });
    },
    async requestSecureDocument(clientId, invoiceId, kind) {
      authorize(user, "operations:manage");
      requireWorkspace();
      await commandGateway.requestSecureDocument(
        clientId,
        invoiceId,
        kind,
        createId(),
      );
    },
    async downloadSecureDocument(documentId) {
      authorize(user, "operations:manage");
      requireWorkspace();
      return commandGateway.downloadSecureDocument(documentId);
    },
    async cancelInvoice(invoiceId, reason) {
      authorize(user, "invoice:cancel");
      requireWorkspace();
      await commandGateway.cancelInvoice({
        commandId: createId(),
        invoiceId,
        reason,
      });
    },
    async createPrivacyRequest(requestType, clientId, note) {
      authorize(user, "client:manage");
      requireWorkspace();
      await commandGateway.createPrivacyRequest({
        commandId: createId(),
        requestType,
        clientId,
        note,
      });
    },
    async createPrivacyIncident(detectedAt, summary) {
      authorize(user, "team:manage");
      requireWorkspace();
      await commandGateway.createPrivacyIncident({ detectedAt, summary });
    },
    async loadPrivacyWorkQueue() {
      authorize(user, "team:manage");
      requireWorkspace();
      return commandGateway.loadPrivacyWorkQueue();
    },
    async updatePrivacyRequest(requestId, action, note, artifactPath) {
      authorize(user, "team:manage");
      requireWorkspace();
      return commandGateway.updatePrivacyRequest(
        requestId, action, note, artifactPath,
      );
    },
    async updatePrivacyIncident(incidentId, action, details) {
      authorize(user, "team:manage");
      requireWorkspace();
      return commandGateway.updatePrivacyIncident(incidentId, action, details);
    },
  };
}
