import type { SupabaseClient } from "@supabase/supabase-js";
import type { CollectionRuleVersionItem, CollectionRuleVersionRequest,
  FinancialApprovalItem, FinancialApprovalRequest, FinancialOperationsConsole,
  FinancialPolicyExplanation } from "../../domain/contracts/FinancialControl";
import { throwIfSupabaseError } from "./publicSupabaseError";

export class SupabaseFinancialControlGateway {
  constructor(private readonly client: SupabaseClient) {}
  async loadFinancialApprovalQueue(): Promise<FinancialApprovalItem[]> {
    const { data, error } = await this.client.rpc("financial_approval_queue");
    throwIfSupabaseError(error, "No se pudo cargar la bandeja de aprobaciones.");
    return ((data as FinancialApprovalItem[] | null) ?? []).map((item) =>
      ({ ...item, amount: Number(item.amount) }));
  }
  async requestFinancialApproval(request: FinancialApprovalRequest) {
    const { error } = await this.client.rpc("request_financial_approval", {
      requested_operation: request.operation, requested_payload: request.payload,
      requested_amount: request.amount, requested_currency: request.currency,
      requested_rationale: request.rationale, requested_idempotency_key: request.commandId,
    });
    throwIfSupabaseError(error, "No se pudo solicitar la aprobación.");
  }
  async decideFinancialApproval(approvalId: string,
    decision: "approve" | "reject", note: string) {
    const { error } = await this.client.rpc("decide_financial_approval", {
      approval_id: approvalId, decision, requested_decision_note: note });
    throwIfSupabaseError(error, "No se pudo decidir la aprobación.");
  }
  async requestPaymentRefund(paymentId: string, amount: number, reason: string) {
    const { error } = await this.client.rpc("request_payment_refund", {
      requested_payment_id: paymentId, requested_amount: amount, requested_reason: reason });
    throwIfSupabaseError(error, "No se pudo solicitar la devolución.");
  }
  async submitCollectionRuleVersion(request: CollectionRuleVersionRequest) {
    const { error } = await this.client.rpc("submit_collection_rule_version", {
      requested_rule_id: request.ruleId, requested_configuration: request.configuration });
    throwIfSupabaseError(error, "No se pudo enviar la versión a revisión.");
  }
  async loadCollectionRuleVersionQueue(): Promise<CollectionRuleVersionItem[]> {
    const { data, error } = await this.client.rpc("collection_rule_version_queue");
    throwIfSupabaseError(error, "No se pudo cargar la revisión de reglas.");
    return (data as CollectionRuleVersionItem[] | null) ?? [];
  }
  async decideCollectionRuleVersion(versionId: string,
    decision: "publish" | "reject", note: string) {
    const { error } = await this.client.rpc("decide_collection_rule_version", {
      requested_version_id: versionId, decision, requested_decision_note: note });
    throwIfSupabaseError(error, "No se pudo decidir la versión.");
  }
  async detectPaymentReconciliationExceptions() {
    const { data, error } = await this.client.rpc("detect_payment_reconciliation_exceptions");
    throwIfSupabaseError(error, "No se pudo ejecutar la conciliación.");
    return Number((data as { detected?: number } | null)?.detected ?? 0);
  }
  async loadFinancialOperationsConsole(): Promise<FinancialOperationsConsole> {
    const { data, error } = await this.client.rpc("financial_operations_console");
    throwIfSupabaseError(error, "No se pudo cargar la operación financiera.");
    const value = data as FinancialOperationsConsole;
    return { ...value,
      settlements: (value?.settlements ?? []).map((item) => ({ ...item,
        grossAmount: Number(item.grossAmount), feeAmount: Number(item.feeAmount),
        taxAmount: Number(item.taxAmount), netAmount: Number(item.netAmount) })),
      chargebacks: (value?.chargebacks ?? []).map((item) => ({ ...item,
        amount: Number(item.amount), evidenceCount: Number(item.evidenceCount) })),
      policies: (value?.policies ?? []).map((item) => ({ ...item,
        amountLimit: item.amountLimit == null ? null : Number(item.amountLimit) })),
      periods: value?.periods ?? [], incidents: value?.incidents ?? [],
      providers: value?.providers ?? [], exports: value?.exports ?? [],
      evidenceExports: value?.evidenceExports ?? [],
    };
  }
  async closeAccountingPeriod(periodId: string, reason: string) {
    const { error } = await this.client.rpc("close_accounting_period", {
      requested_period_id: periodId, requested_reason: reason });
    throwIfSupabaseError(error, "No se pudo cerrar el periodo.");
  }
  async reconcilePaymentSettlement(settlementId: string) {
    const { error } = await this.client.rpc("reconcile_payment_settlement", {
      requested_settlement_id: settlementId });
    throwIfSupabaseError(error, "No se pudo conciliar la liquidación.");
  }
  async requestFinancialExport(periodId: string, erpKey: string) {
    const { data, error } = await this.client.rpc("request_financial_export", {
      requested_period_id: periodId, requested_erp_key: erpKey });
    throwIfSupabaseError(error, "No se pudo solicitar la exportación.");
    return String(data);
  }
  async requestFinancialEvidenceExport(periodId: string) {
    const { data, error } = await this.client.rpc("request_financial_evidence_export", {
      requested_period_id: periodId });
    throwIfSupabaseError(error, "No se pudo solicitar la evidencia firmada.");
    return String(data);
  }
  async explainFinancialBlock(operation: string, amount: number,
    currency: string): Promise<FinancialPolicyExplanation> {
    const { data, error } = await this.client.rpc("explain_financial_block", {
      requested_operation: operation, requested_amount: amount,
      requested_currency: currency });
    throwIfSupabaseError(error, "No se pudo evaluar la política.");
    return data as unknown as FinancialPolicyExplanation;
  }
  async requestFinancialArchive(from: string, to: string, reason: string) {
    const { data, error } = await this.client.rpc("request_financial_archive", {
      requested_from: from, requested_to: to, requested_reason: reason });
    throwIfSupabaseError(error, "No se pudo solicitar el archivo financiero.");
    return String(data);
  }
}
