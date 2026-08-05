import type { WorkspaceCommandGateway } from "../../domain/contracts/WorkspaceGateway";
import { createOperationalPlatformActions } from "./createOperationalPlatformActions";

export function createFinancialControlActions(gateway: WorkspaceCommandGateway) {
  return {
    ...createOperationalPlatformActions(gateway),
    loadFinancialApprovalQueue: gateway.loadFinancialApprovalQueue?.bind(gateway),
    requestFinancialApproval: gateway.requestFinancialApproval?.bind(gateway),
    decideFinancialApproval: gateway.decideFinancialApproval?.bind(gateway),
    requestPaymentRefund: gateway.requestPaymentRefund?.bind(gateway),
    submitCollectionRuleVersion: gateway.submitCollectionRuleVersion?.bind(gateway),
    loadCollectionRuleVersionQueue: gateway.loadCollectionRuleVersionQueue?.bind(gateway),
    decideCollectionRuleVersion: gateway.decideCollectionRuleVersion?.bind(gateway),
    detectPaymentReconciliationExceptions:
      gateway.detectPaymentReconciliationExceptions?.bind(gateway),
    loadFinancialOperationsConsole: gateway.loadFinancialOperationsConsole?.bind(gateway),
    closeAccountingPeriod: gateway.closeAccountingPeriod?.bind(gateway),
    reconcilePaymentSettlement: gateway.reconcilePaymentSettlement?.bind(gateway),
    requestFinancialExport: gateway.requestFinancialExport?.bind(gateway),
    requestFinancialEvidenceExport: gateway.requestFinancialEvidenceExport?.bind(gateway),
    explainFinancialBlock: gateway.explainFinancialBlock?.bind(gateway),
    requestFinancialArchive: gateway.requestFinancialArchive?.bind(gateway),
  };
}
