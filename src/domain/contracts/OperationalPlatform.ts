import type { CurrencyCode } from "../models";

export interface OperationalWorkItem {
  id: string;
  sourceType: string;
  title: string;
  detail: string;
  priority: "low" | "medium" | "high" | "critical";
  status: "open" | "in_progress" | "blocked" | "completed" | "dismissed";
  slaDueAt?: string | null;
  assignedTo?: string | null;
  version: number;
}

export interface SavedWorkspaceView {
  id: string; name: string; capability: string;
  query: Record<string, unknown>; shared: boolean;
}
export interface StrategyExperiment {
  id: string; name: string; hypothesis: string; metric: string;
  allocationPercent: number; status: string; startsAt?: string | null; endsAt?: string | null;
}
export interface StrategyBacktest {
  id: string; name: string; status: string; metrics?: Record<string, unknown> | null;
  sha256?: string | null; createdAt: string; lastError?: string | null;
}
export interface TrustedDeviceSummary {
  id: string; displayName: string; trustLevel: string; lastSeenAt: string; revokedAt?: string | null;
}
export interface JustInTimeAccessSummary {
  id: string; permission: string; reason: string; durationMinutes: number;
  status: string; expiresAt?: string | null; createdAt: string;
}
export interface IntegrationApprovalSummary {
  id: string; name: string; providerKey: string; environment: string;
  capabilities: string[]; status: string; createdAt: string;
}
export interface ScheduledReportSummary {
  id: string; name: string; type: string; recurrence: string; status: string;
  nextRunAt: string; lastRunAt?: string | null; sha256?: string | null; lastError?: string | null;
}
export interface RetentionPolicySummary {
  id: string; version: number; status: string; categoryDays: Record<string, number>;
  legalBasis: string; createdAt: string;
}
export interface FeatureFlagLifecycleSummary {
  key: string; successMetric: string; expiresAt: string; reviewStatus: string;
}
export interface PortalPlanSummary {
  id: string; clientId: string; installmentCount: number; totalAmount: number;
  currency: CurrencyCode; status: string; createdAt: string;
}
export interface ProductionValidationSummary {
  id: string; type: string; environment: string; status: string;
  releaseId: string; evidenceReference: string; completedAt: string;
}
export interface PresenceSummary {
  profileId: string; capability: string; entityType?: string | null;
  entityId?: string | null; expiresAt: string;
}

export interface OperationalImprovementConsole {
  computedAt: string;
  workItems: OperationalWorkItem[];
  savedViews: SavedWorkspaceView[];
  experiments: StrategyExperiment[];
  backtests: StrategyBacktest[];
  devices: TrustedDeviceSummary[];
  accessRequests: JustInTimeAccessSummary[];
  integrations: IntegrationApprovalSummary[];
  reports: ScheduledReportSummary[];
  retentionPolicies: RetentionPolicySummary[];
  featureFlags: FeatureFlagLifecycleSummary[];
  portalPlans: PortalPlanSummary[];
  validations: ProductionValidationSummary[];
  presence: PresenceSummary[];
}

export interface EnterpriseEvolutionConsole {
  computedAt: string;
  roleWorkspaces: Array<{ id: string; role: string; defaultCapability: string; capabilities: string[] }>;
  bulkOperations: Array<{ id: string; operationType: string; targetType: string; previewCount: number;
    previewAmount: number; status: string; createdAt: string }>;
  contactGuardrails?: { maxContacts: number; cooldownHours: number; quietStart: string;
    quietEnd: string; respectDisputes: boolean; respectVulnerability: boolean; preferredChannelLearning: boolean } | null;
  unidentifiedPayments: Array<{ id: string; reference: string; amount: number; currency: CurrencyCode;
    status: string; receivedAt: string }>;
  adjustments: Array<{ id: string; type: string; entityType: string; amount: number;
    currency: CurrencyCode; status: string; createdAt: string }>;
  identityConnections: Array<{ id: string; providerType: string; providerReference: string;
    provisioningMode: string; status: string }>;
  accessPolicies: Array<{ id: string; name: string; minimumDeviceTrust: string;
    requireAal2: boolean; riskThreshold: number; status: string }>;
  exports: Array<{ id: string; type: string; classification: string; watermark: string;
    status: string; createdAt: string }>;
  archives: Array<{ id: string; dataClass: string; from: string; to: string; status: string; createdAt: string }>;
  extensions: Array<{ id: string; key: string; version: string; permissions: string[]; status: string }>;
  webhooks: Array<{ id: string; name: string; events: string[]; status: string; failures: number }>;
  metrics: Array<{ id: string; key: string; name: string; definition: string; grain: string; qualityStatus: string }>;
  journeys: Array<{ id: string; key: string; environment: string; status: string; releaseId: string; createdAt: string }>;
  intelligence: Array<{ type: string; segment: string; sampleSize: number; metrics: Record<string, unknown>;
    suppressed: boolean; explanation: string }>;
}

export interface StrategicExpansionConsole {
  computedAt: string;
  cases: Array<{ id: string; clientId?: string | null; type: string; title: string; status: string; riskScore?: number | null; slaDueAt?: string | null }>;
  relationships: Array<{ id: string; fromType: string; toType: string; relationType: string; confidence: number; status: string }>;
  visits: Array<{ id: string; clientId: string; status: string; scheduledAt: string; assignedTo: string }>;
  connectors: Array<{ id: string; type: string; providerKey: string; capabilities: string[]; status: string }>;
  communications: Array<{ id: string; type: string; clientId: string; summary: string; status: string; occurredAt: string }>;
  financial: Array<{ id: string; type: string; entityType: string; amount?: number | null; currency?: CurrencyCode | null; status: string; createdAt: string }>;
  intelligence: Array<{ id: string; type: string; entityType: string; reference: string; qualityScore?: number | null; status: string; payload: Record<string, unknown>; generatedAt: string }>;
  simulations: Array<{ id: string; type: string; key: string; status: string; metrics?: Record<string, unknown> | null; findings?: unknown[] | null; createdAt: string }>;
  privacyControls: Array<{ id: string; type: string; targetType: string; status: string; expiresAt?: string | null; createdAt: string }>;
  securityOperations: Array<{ id: string; type: string; severity: string; title: string; status: string; detectedAt: string }>;
  workforcePlans: Array<{ id: string; type: string; name: string; segment: string; status: string; configuration: Record<string, unknown> }>;
  productRecords: Array<{ id: string; type: string; key: string; status: string; configuration: Record<string, unknown>; scheduledAt?: string | null }>;
  accessibility?: { mode: "aa" | "aaa" | "custom"; fontScale: number; highContrast: boolean; reducedMotion: boolean; enhancedFocus: boolean; dyslexiaFriendly: boolean; screenReaderOptimization: boolean } | null;
}

export interface NextEvolutionConsole {
  computedAt: string;
  executive: { overdueCount: number; overdueAmount: number; openInvoices: number; openAlerts: number; pendingApprovals: number; openCases: number };
  approvals: Array<{ id: string; type: string; label: string; status: string; createdAt: string; requestedBy: string }>;
  cases: Array<{ id: string; title: string; type: string; status: string; riskScore?: number | null; slaDueAt?: string | null; events: number }>;
  activations: Array<{ id: string; capabilityKey: string; providerKey: string; environment: string; status: string; createdAt: string }>;
  recommendations: Array<{ id: string; entityType: string; entityId: string; type: string; recommendation: Record<string, unknown>; confidence: number; status: string; evidence: unknown[] }>;
  alerts: Array<{ id: string; type: string; severity: string; title: string; detail: string; status: string; detectedAt: string }>;
  policies: Array<{ id: string; key: string; version: number; type: string; status: string; createdAt: string }>;
  quality: Array<{ id: string; type: string; entityType: string; field?: string | null; severity: string; status: string; detectedAt: string }>;
  forecasts: Array<{ id: string; name: string; currency: CurrencyCode; status: string; lower?: number | null; expected?: number | null; upper?: number | null; confidence?: number | null; generatedAt?: string | null }>;
  fieldSync: Array<{ id: string; operationCount: number; status: string; uploadedAt: string }>;
  incidents: Array<{ id: string; type: string; severity: string; title: string; status: string; events: number }>;
  models: Array<{ id: string; key: string; version: string; type: string; status: string; createdAt: string }>;
  integrations: Array<{ id: string; key: string; version: string; permissions: string[]; status: string }>;
  countries: Array<{ id: string; countryCode: string; version: number; status: string; configuration: Record<string, unknown> }>;
  profitability: Array<{ id: string; dimensionType: string; dimensionKey: string; currency: CurrencyCode; recovered: number; cost: number; contribution: number }>;
  accessibilityAudits: Array<{ id: string; route: string; standard: string; technology: string; environment: string; status: string; releaseId: string; createdAt: string }>;
}

export interface StrategyExperimentRequest {
  name: string; hypothesis: string;
  variants: Array<{ key: string; label: string; treatment: string }>;
  metric: "recovered_amount" | "promise_kept" | "days_to_pay" | "contact_rate";
  allocationPercent: number; startsAt: string; endsAt: string;
}

export interface OperationalPlatformGateway {
  loadOperationalImprovementConsole?(): Promise<OperationalImprovementConsole>;
  saveWorkspaceView?(name: string, capability: string,
    query: Record<string, unknown>, shared: boolean): Promise<string>;
  createOperationalWorkItem?(sourceType: string, sourceKey: string, title: string,
    detail: string, priority: OperationalWorkItem["priority"], slaDueAt?: string): Promise<string>;
  completeOperationalWorkItem?(itemId: string, outcome: string, version: number): Promise<void>;
  requestCollectionStrategyBacktest?(name: string, configuration: Record<string, unknown>,
    startedOn: string, endedOn: string): Promise<string>;
  createCollectionStrategyExperiment?(request: StrategyExperimentRequest): Promise<string>;
  registerTrustedDevice?(fingerprintHash: string, providerReference: string,
    displayName: string): Promise<string>;
  requestJustInTimeAccess?(permission: string, reason: string, durationMinutes: number): Promise<string>;
  submitIntegrationApproval?(name: string, providerKey: string, environment: "sandbox" | "production",
    capabilities: string[]): Promise<string>;
  configureRetentionPolicy?(categoryDays: Record<string, number>, legalBasis: string): Promise<string>;
  scheduleOperationalReport?(name: string, type: string, recurrence: string,
    deliveryReference: string): Promise<string>;
  configureFeatureFlagLifecycle?(flagKey: string, successMetric: string,
    expiresAt: string): Promise<void>;
  configureNotificationPreferences?(channels: string[], eventTypes: string[],
    quietStart: string, quietEnd: string, timezone: string): Promise<void>;
  registerPushSubscriptionReference?(providerReference: string, endpointHash: string,
    deviceLabel: string): Promise<string>;
  configureFiscalCalendar?(name: string, startsMonth: number, closeDay: number): Promise<string>;
  renewPresenceLease?(capability: string, entityType?: string, entityId?: string): Promise<string>;
  loadEnterpriseEvolutionConsole?(): Promise<EnterpriseEvolutionConsole>;
  configureEnterpriseCapability?(capability: string, config: Record<string, unknown>): Promise<string>;
  requestEnterpriseOperation?(operation: string, payload: Record<string, unknown>, idempotencyKey: string): Promise<string>;
  transitionBulkOperation?(operationId: string, action: "submit" | "approve" | "undo"): Promise<void>;
  decideEnterpriseRequest?(type: "financial_adjustment" | "protected_export" | "cold_storage",
    requestId: string, decision: "approve" | "reject"): Promise<void>;
  loadStrategicExpansionConsole?(): Promise<StrategicExpansionConsole>;
  configureStrategicCapability?(capability: string, config: Record<string, unknown>): Promise<string>;
  requestStrategicOperation?(operation: string, payload: Record<string, unknown>, idempotencyKey: string): Promise<string>;
  decideStrategicRequest?(type: "financial" | "privacy_security", requestId: string,
    decision: "approve" | "reject"): Promise<void>;
  loadNextEvolutionConsole?(): Promise<NextEvolutionConsole>;
  configureNextEvolution?(capability: string, config: Record<string, unknown>): Promise<string>;
  requestNextEvolution?(operation: string, payload: Record<string, unknown>, idempotencyKey: string): Promise<string>;
  decideNextEvolution?(type: "activation" | "policy" | "model" | "marketplace" | "country" | "forecast",
    requestId: string, decision: "approve" | "reject"): Promise<void>;
}
