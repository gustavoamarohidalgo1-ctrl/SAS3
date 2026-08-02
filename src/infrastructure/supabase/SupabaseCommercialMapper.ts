import type { WorkspaceData } from "../../domain/contracts/WorkspaceGateway";
import type {
  AdministrativeAuditEntry,
  PortfolioImportJob,
  MessageTemplateDraft,
  SalesOrder,
  SecureDocument,
  WorkspaceNotification,
} from "../../domain/models";
import { normalizeAmount, parseCurrency } from "../../domain/money";

type CommercialData = Pick<
  WorkspaceData,
  | "salesOrders"
  | "notifications"
  | "secureDocuments"
  | "administrativeAudit"
  | "importJobs"
  | "messageTemplateDrafts"
>;
type Row = Record<string, unknown>;

function record(value: unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("La operación comercial no tiene un formato válido.");
  }
  return value as Row;
}

function list(value: unknown) {
  if (!Array.isArray(value)) {
    throw new Error("La operación comercial no tiene un formato válido.");
  }
  return value;
}

export function mapCommercialWorkspace(value: unknown): CommercialData {
  const response = record(value);
  return {
    salesOrders: list(response.orders).map((value): SalesOrder => {
      const item = record(value);
      const currency = parseCurrency(String(item.currency));
      return {
        id: String(item.id),
        clientId: String(item.clientId),
        salespersonId: item.salespersonId == null
          ? undefined : String(item.salespersonId),
        number: String(item.number),
        amount: normalizeAmount(Number(item.amount), currency),
        currency,
        status: item.status as SalesOrder["status"],
        rationale: item.rationale == null ? undefined : String(item.rationale),
        reviewedBy: item.reviewedBy == null
          ? undefined : String(item.reviewedBy),
        reviewedAt: item.reviewedAt == null
          ? undefined : String(item.reviewedAt),
        invoiceId: item.invoiceId == null ? undefined : String(item.invoiceId),
        createdAt: String(item.createdAt),
      };
    }),
    notifications: list(response.notifications).map(
      (value): WorkspaceNotification => {
        const item = record(value);
        return {
          id: String(item.id),
          kind: item.kind as WorkspaceNotification["kind"],
          severity: item.severity as WorkspaceNotification["severity"],
          title: String(item.title),
          detail: String(item.detail),
          entityId: item.entityId == null ? undefined : String(item.entityId),
          readAt: item.readAt == null ? undefined : String(item.readAt),
          createdAt: String(item.createdAt),
        };
      },
    ),
    secureDocuments: list(response.documents).map((value): SecureDocument => {
      const item = record(value);
      return {
        id: String(item.id),
        clientId: String(item.clientId),
        invoiceId: item.invoiceId == null ? undefined : String(item.invoiceId),
        kind: item.kind as SecureDocument["kind"],
        fileName: String(item.fileName),
        status: item.status as SecureDocument["status"],
        checksumSha256: item.checksumSha256 == null
          ? undefined : String(item.checksumSha256),
        failureReason: item.failureReason == null
          ? undefined : String(item.failureReason),
        expiresAt: item.expiresAt == null ? undefined : String(item.expiresAt),
        createdAt: String(item.createdAt),
      };
    }),
    administrativeAudit: list(response.audit).map(
      (value): AdministrativeAuditEntry => {
        const item = record(value);
        return {
          id: String(item.id),
          actorName: String(item.actorName),
          entityType: String(item.entityType),
          entityId: String(item.entityId),
          action: String(item.action),
          createdAt: String(item.createdAt),
        };
      },
    ),
    importJobs: list(response.importJobs).map((value): PortfolioImportJob => {
      const item = record(value);
      return {
        id: String(item.id),
        fileName: String(item.fileName),
        status: item.status as PortfolioImportJob["status"],
        totalRows: Number(item.totalRows),
        processedRows: Number(item.processedRows),
        importedRows: Number(item.importedRows),
        skippedRows: Number(item.skippedRows ?? 0),
        failedRows: Number(item.failedRows),
        lastError: item.lastError == null ? undefined : String(item.lastError),
        createdAt: String(item.createdAt),
      };
    }),
    messageTemplateDrafts: list(response.templateDrafts).map(
      (value): MessageTemplateDraft => {
        const item = record(value);
        return {
          id: String(item.id),
          name: String(item.name),
          language: String(item.language),
          category: String(item.category),
          body: String(item.body),
          variables: list(item.variables).map(String),
          status: item.status as MessageTemplateDraft["status"],
          failureReason: item.failureReason == null
            ? undefined : String(item.failureReason),
          updatedAt: String(item.updatedAt),
        };
      },
    ),
  };
}
