export interface FinancialApprovalItem {
  id: string;
  operation: "bulk_payment" | "payment_reversal" | "credit_limit" | "portfolio_export";
  amount: number;
  currency: string;
  rationale: string;
  status: "pending" | "approved" | "rejected" | "consumed" | "expired";
  requestedBy: string;
  expiresAt: string;
  createdAt: string;
}

export interface FinancialApprovalRequest {
  operation: FinancialApprovalItem["operation"];
  payload: Record<string, unknown>;
  amount: number;
  currency: string;
  rationale: string;
  commandId: string;
}

export interface CollectionRuleVersionRequest {
  ruleId: string;
  configuration: Record<string, unknown>;
}

export interface CollectionRuleVersionItem extends CollectionRuleVersionRequest {
  id: string;
  ruleName: string;
  version: number;
  status: "pending_review" | "published" | "rejected" | "superseded";
  createdAt: string;
}

export interface FinancialSettlementSummary {
  id: string; providerKey: string; reference: string; currency: string;
  grossAmount: number; feeAmount: number; taxAmount: number; netAmount: number;
  status: "imported" | "review" | "reconciled"; settledAt: string;
}
export interface AccountingPeriodSummary {
  id: string; startsOn: string; endsOn: string; status: "open" | "closing" | "closed" | "reopened";
  ledgerRootHash?: string | null;
}
export interface ChargebackSummary {
  id: string; providerCaseId: string; amount: number; currency: string; status: string;
  evidenceDueAt?: string | null; evidenceCount: number;
}
export interface FinancialIncidentSummary {
  id: string; type: string; severity: string; status: string; summary: string; detectedAt: string;
}
export interface ProviderCircuitSummary {
  providerKey: string; state: "closed" | "open" | "half_open"; consecutiveFailures: number;
  retryAfter?: string | null; lastSuccessAt?: string | null; lastFailureAt?: string | null;
}
export interface FinancialExportSummary {
  id: string; erpKey: string; status: string; sha256?: string | null; createdAt: string;
}
export interface FinancialEvidenceExportSummary {
  id: string; periodId: string; status: string; sha256?: string | null;
  signatureReference?: string | null; lastError?: string | null; createdAt: string;
}
export interface FinancialPolicySummary {
  id: string; name: string; operation: string; role?: string | null; currency?: string | null;
  amountLimit?: number | null; requireAal2: boolean; enabled: boolean;
}
export interface FinancialOperationsConsole {
  computedAt: string;
  settlements: FinancialSettlementSummary[]; periods: AccountingPeriodSummary[];
  chargebacks: ChargebackSummary[]; incidents: FinancialIncidentSummary[];
  providers: ProviderCircuitSummary[]; exports: FinancialExportSummary[];
  evidenceExports: FinancialEvidenceExportSummary[];
  policies: FinancialPolicySummary[];
}
export interface FinancialPolicyExplanation {
  allowed: boolean; reason: string; policyId?: string; policyName?: string;
}

export interface FinancialControlGateway {
  loadFinancialApprovalQueue?(): Promise<FinancialApprovalItem[]>;
  requestFinancialApproval?(request: FinancialApprovalRequest): Promise<void>;
  decideFinancialApproval?(approvalId: string, decision: "approve" | "reject",
    note: string): Promise<void>;
  requestPaymentRefund?(paymentId: string, amount: number, reason: string): Promise<void>;
  submitCollectionRuleVersion?(request: CollectionRuleVersionRequest): Promise<void>;
  loadCollectionRuleVersionQueue?(): Promise<CollectionRuleVersionItem[]>;
  decideCollectionRuleVersion?(versionId: string, decision: "publish" | "reject",
    note: string): Promise<void>;
  detectPaymentReconciliationExceptions?(): Promise<number>;
  loadFinancialOperationsConsole?(): Promise<FinancialOperationsConsole>;
  closeAccountingPeriod?(periodId: string, reason: string): Promise<void>;
  reconcilePaymentSettlement?(settlementId: string): Promise<void>;
  requestFinancialExport?(periodId: string, erpKey: string): Promise<string>;
  requestFinancialEvidenceExport?(periodId: string): Promise<string>;
  explainFinancialBlock?(operation: string, amount: number,
    currency: string): Promise<FinancialPolicyExplanation>;
  requestFinancialArchive?(from: string, to: string, reason: string): Promise<string>;
}
