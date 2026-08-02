import type {
  CollectionCommandGateway,
  WorkspaceData,
} from "../../domain/contracts/WorkspaceGateway";
import type { CurrentUser } from "../../domain/models";
import { authorize } from "../../modules/identity/domain/permissions";
import type { CobraClaroStore } from "../providers/CobraClaroContext";

export type SupabaseOperationalActions = Pick<
  CobraClaroStore,
  | "completeCollectionTask"
  | "createInvoiceDispute"
  | "updateInvoiceDispute"
  | "saveCollectionRule"
>;

export function createSupabaseOperationalActions({
  commandGateway,
  user,
  workspace,
  createId,
}: {
  commandGateway: CollectionCommandGateway;
  user: CurrentUser | null;
  workspace: WorkspaceData | null;
  createId: () => string;
}): SupabaseOperationalActions {
  const requireWorkspace = () => {
    if (!workspace) throw new Error("El espacio de trabajo no está cargado.");
  };
  return {
    async completeCollectionTask(taskId, outcome) {
      authorize(user, "operations:manage");
      requireWorkspace();
      await commandGateway.completeCollectionTask({
        commandId: createId(),
        taskId,
        outcome,
      });
    },
    async createInvoiceDispute(invoiceId, reason, details) {
      authorize(user, "operations:manage");
      requireWorkspace();
      await commandGateway.createInvoiceDispute({
        commandId: createId(),
        invoiceId,
        reason,
        category: details?.category,
        disputedAmount: details?.disputedAmount,
        dueAt: details?.dueAt,
      });
    },
    async updateInvoiceDispute(disputeId, status, resolution) {
      authorize(user, "operations:manage");
      requireWorkspace();
      await commandGateway.updateInvoiceDispute({
        commandId: createId(),
        disputeId,
        status,
        resolution,
      });
    },
    async saveCollectionRule(rule) {
      authorize(user, "automation:manage");
      requireWorkspace();
      await commandGateway.saveCollectionRule({
        commandId: createId(),
        ruleId: rule.id,
        name: rule.name,
        offsetDays: rule.offsetDays,
        channel: rule.channel,
        templateName: rule.templateName,
        active: rule.active,
        requireHumanApproval: rule.requireHumanApproval,
      });
    },
  };
}
