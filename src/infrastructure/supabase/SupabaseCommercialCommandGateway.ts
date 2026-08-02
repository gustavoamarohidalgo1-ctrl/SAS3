import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AssignClientSalespersonCommand,
  CreateSalesOrderCommand,
  ReviewSalesOrderCommand,
  SecureDocumentDownload,
  TransitionSalesOrderCommand,
} from "../../domain/contracts/WorkspaceGateway";
import { throwIfSupabaseError } from "./publicSupabaseError";

export class SupabaseCommercialCommandGateway {
  constructor(private readonly client: SupabaseClient) {}

  async createSalesOrder(command: CreateSalesOrderCommand) {
    const { error } = await this.client.rpc("execute_commercial_command", {
      command_type: "create_sales_order",
      requested_payload: {
        clientId: command.clientId,
        number: command.number,
        amount: command.amount,
        currency: command.currency,
      },
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async reviewSalesOrder(command: ReviewSalesOrderCommand) {
    const { error } = await this.client.rpc("execute_commercial_command", {
      command_type: "review_sales_order",
      requested_payload: {
        orderId: command.orderId,
        decision: command.decision,
        rationale: command.rationale,
      },
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async transitionSalesOrder(command: TransitionSalesOrderCommand) {
    const { error } = await this.client.rpc("transition_sales_order", {
      requested_order_id: command.orderId,
      transition: command.transition,
      rationale: command.rationale,
      requested_invoice_id: command.invoiceId ?? null,
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error, "No se pudo cerrar el pedido.");
  }

  async assignClientSalesperson(command: AssignClientSalespersonCommand) {
    const { error } = await this.client.rpc("execute_commercial_command", {
      command_type: "assign_client_salesperson",
      requested_payload: {
        clientId: command.clientId,
        salespersonId: command.salespersonId ?? null,
      },
      idempotency_key: command.commandId,
    });
    throwIfSupabaseError(error);
  }

  async saveMessageTemplateDraft(
    name: string,
    language: string,
    category: string,
    body: string,
    commandId: string,
  ) {
    const { error } = await this.client.rpc("save_message_template_draft", {
      template_name: name,
      template_language: language,
      template_category: category,
      template_body: body,
      idempotency_key: commandId,
    });
    throwIfSupabaseError(error, "No se pudo guardar la plantilla.");
  }

  async submitMessageTemplate(templateId: string, commandId: string) {
    const { error } = await this.client.rpc("submit_message_template", {
      requested_template_id: templateId,
      idempotency_key: commandId,
    });
    throwIfSupabaseError(error, "No se pudo enviar la plantilla.");
  }

  async setNotificationState(
    notificationId: string,
    action: "read" | "dismiss" | "snooze" | "restore",
    snoozedUntil?: string,
  ) {
    const { error } = await this.client.rpc(
      "set_workspace_notification_state",
      {
        notification_key: notificationId,
        notification_action: action,
        snoozed_until: snoozedUntil ?? null,
      },
    );
    throwIfSupabaseError(error, "No se pudo actualizar la notificación.");
  }

  async cancelPortfolioImport(jobId: string, reason: string) {
    const { error } = await this.client.rpc("cancel_portfolio_import", {
      requested_job_id: jobId,
      reason,
    });
    throwIfSupabaseError(error, "No se pudo cancelar la importación.");
  }

  async requestSecureDocument(
    clientId: string,
    invoiceId: string | undefined,
    kind: "invoice" | "statement" | "privacy_export",
    commandId: string,
  ) {
    const { error } = await this.client.rpc("request_secure_document", {
      requested_client_id: clientId,
      requested_invoice_id: invoiceId ?? null,
      document_kind: kind,
      idempotency_key: commandId,
    });
    throwIfSupabaseError(error, "No se pudo solicitar el documento.");
  }

  async downloadSecureDocument(
    documentId: string,
  ): Promise<SecureDocumentDownload> {
    const { data, error } = await this.client.functions.invoke(
      "secure-document-download",
      { body: { documentId } },
    );
    throwIfSupabaseError(error, "No se pudo descargar el documento.");
    return data as SecureDocumentDownload;
  }
}
