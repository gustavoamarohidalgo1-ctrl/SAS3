import { createContext, useContext, type Context } from "react";
import type { CobraClaroStore } from "./CobraClaroContext";

// Porciones del store por dominio. Cada porción tiene su propio contexto (ver
// CobraClaroSliceProviders.tsx) para que una vista solo se vuelva a renderizar
// cuando cambia la porción que consume, no ante cualquier cambio del store.
// La partición es exhaustiva: SlicePartitionComplete falla en compilación si
// una clave de CobraClaroStore queda fuera de las tres porciones.

// Identidad y configuración de la organización: cambia al iniciar/cerrar
// sesión o al cambiar de organización, no con la actividad de la cartera.
export type CobraClaroSessionSlice = Pick<
  CobraClaroStore,
  | "user"
  | "runtime"
  | "enabledCapabilities"
  | "currency"
  | "region"
  | "today"
  | "subscription"
  | "organizationMemberCount"
  | "login"
  | "logout"
  | "terminateOtherSessions"
  | "loadMfaStatus"
  | "beginTotpEnrollment"
  | "verifyTotp"
>;

// Cartera: clientes, facturas, pagos, promesas, evaluaciones y sus métricas.
export type CobraClaroPortfolioSlice = Pick<
  CobraClaroStore,
  | "invoices"
  | "payments"
  | "promises"
  | "evaluations"
  | "processedCommands"
  | "outbox"
  | "clients"
  | "invoicePage"
  | "invoicePageLoading"
  | "portfolioSummary"
  | "clientRiskSummary"
  | "portfolioWindow"
  | "weeklyValueReport"
  | "secureDocuments"
  | "loadInvoicePage"
  | "loadClientPage"
  | "loadClientActivityPage"
  | "loadActivationFunnel"
  | "searchWorkspace"
  | "createInvoice"
  | "registerPayment"
  | "registerBulkPayments"
  | "registerPromise"
  | "addEvaluation"
  | "importCsv"
  | "cancelInvoice"
  | "saveClient"
  | "archiveClient"
  | "recordWhatsappConsent"
  | "createPortalLink"
  | "requestSecureDocument"
  | "downloadSecureDocument"
>;

// Operación diaria: ciclo de vida del workspace, cobranza operativa, mensajería,
// equipo, fiscal, banco, comercial, privacidad y credenciales de API.
export type CobraClaroOperationsSlice = Pick<
  CobraClaroStore,
  | "loading"
  | "workspaceError"
  | "refreshWorkspace"
  | "resetDemo"
  | "taxDocuments"
  | "bankMovements"
  | "collectionTasks"
  | "invoiceDisputes"
  | "collectionRules"
  | "teamMembers"
  | "messageEvents"
  | "messageTemplates"
  | "whatsappConnected"
  | "operationsWindow"
  | "operationalHealth"
  | "loadFinancialApprovalQueue"
  | "requestFinancialApproval"
  | "decideFinancialApproval"
  | "requestPaymentRefund"
  | "submitCollectionRuleVersion"
  | "loadCollectionRuleVersionQueue"
  | "decideCollectionRuleVersion"
  | "detectPaymentReconciliationExceptions"
  | "loadFinancialOperationsConsole"
  | "closeAccountingPeriod"
  | "reconcilePaymentSettlement"
  | "requestFinancialExport"
  | "requestFinancialEvidenceExport"
  | "explainFinancialBlock"
  | "requestFinancialArchive"
  | "loadOperationalImprovementConsole"
  | "saveWorkspaceView"
  | "createOperationalWorkItem"
  | "completeOperationalWorkItem"
  | "requestCollectionStrategyBacktest"
  | "createCollectionStrategyExperiment"
  | "registerTrustedDevice"
  | "requestJustInTimeAccess"
  | "submitIntegrationApproval"
  | "configureRetentionPolicy"
  | "scheduleOperationalReport"
  | "configureFeatureFlagLifecycle"
  | "configureNotificationPreferences"
  | "registerPushSubscriptionReference"
  | "configureFiscalCalendar"
  | "renewPresenceLease"
  | "loadEnterpriseEvolutionConsole"
  | "configureEnterpriseCapability"
  | "requestEnterpriseOperation"
  | "transitionBulkOperation"
  | "decideEnterpriseRequest"
  | "loadStrategicExpansionConsole"
  | "configureStrategicCapability"
  | "requestStrategicOperation"
  | "decideStrategicRequest"
  | "loadNextEvolutionConsole"
  | "configureNextEvolution"
  | "requestNextEvolution"
  | "decideNextEvolution"
  | "salesOrders"
  | "notifications"
  | "administrativeAudit"
  | "importJobs"
  | "messageTemplateDrafts"
  | "loadTaxDocumentPage"
  | "syncTaxDocuments"
  | "reviewTaxDocument"
  | "syncBankMovements"
  | "reviewBankMovement"
  | "completeCollectionTask"
  | "createInvoiceDispute"
  | "updateInvoiceDispute"
  | "saveCollectionRule"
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
  | "createPrivacyRequest"
  | "createPrivacyIncident"
  | "loadPrivacyWorkQueue"
  | "updatePrivacyRequest"
  | "updatePrivacyIncident"
  | "loadApiClients"
  | "createApiClient"
  | "rotateApiClient"
  | "revokeApiClient"
>;

type SliceKeys =
  | keyof CobraClaroSessionSlice
  | keyof CobraClaroPortfolioSlice
  | keyof CobraClaroOperationsSlice;

type AssertNever<T extends never> = T;

export type SlicePartitionComplete = AssertNever<
  Exclude<keyof CobraClaroStore, SliceKeys>
>;

export const CobraClaroSessionContext =
  createContext<CobraClaroSessionSlice | null>(null);
export const CobraClaroPortfolioContext =
  createContext<CobraClaroPortfolioSlice | null>(null);
export const CobraClaroOperationsContext =
  createContext<CobraClaroOperationsSlice | null>(null);

function useSlice<T>(context: Context<T | null>, hook: string): T {
  const value = useContext(context);
  if (!value) throw new Error(`${hook} requiere CobraClaroProvider.`);
  return value;
}

export function useCobraClaroSession() {
  return useSlice(CobraClaroSessionContext, "useCobraClaroSession");
}

export function useCobraClaroPortfolio() {
  return useSlice(CobraClaroPortfolioContext, "useCobraClaroPortfolio");
}

export function useCobraClaroOperations() {
  return useSlice(CobraClaroOperationsContext, "useCobraClaroOperations");
}
