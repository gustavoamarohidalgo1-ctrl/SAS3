import type { SupabaseClient } from "@supabase/supabase-js";
import type { EnterpriseEvolutionConsole, NextEvolutionConsole, OperationalImprovementConsole, OperationalPlatformGateway, StrategicExpansionConsole,
  StrategyExperimentRequest } from "../../domain/contracts/OperationalPlatform";
import { throwIfSupabaseError } from "./publicSupabaseError";

export class SupabaseOperationalPlatformGateway implements OperationalPlatformGateway {
  constructor(private readonly client: SupabaseClient) {}

  async loadOperationalImprovementConsole(): Promise<OperationalImprovementConsole> {
    const { data, error } = await this.client.rpc("operational_improvement_console");
    throwIfSupabaseError(error, "No se pudo cargar el centro operativo.");
    const value = (data ?? {}) as Partial<OperationalImprovementConsole>;
    return {
      computedAt: value.computedAt ?? new Date().toISOString(),
      workItems: (value.workItems ?? []).map((item) => ({ ...item, version: Number(item.version) })),
      savedViews: value.savedViews ?? [],
      experiments: (value.experiments ?? []).map((item) => ({ ...item,
        allocationPercent: Number(item.allocationPercent) })),
      backtests: value.backtests ?? [], devices: value.devices ?? [],
      accessRequests: (value.accessRequests ?? []).map((item) => ({ ...item,
        durationMinutes: Number(item.durationMinutes) })),
      integrations: value.integrations ?? [], reports: value.reports ?? [],
      retentionPolicies: (value.retentionPolicies ?? []).map((item) => ({ ...item,
        version: Number(item.version) })), featureFlags: value.featureFlags ?? [],
      portalPlans: (value.portalPlans ?? []).map((item) => ({ ...item,
        installmentCount: Number(item.installmentCount), totalAmount: Number(item.totalAmount) })),
      validations: value.validations ?? [], presence: value.presence ?? [],
    };
  }

  async saveWorkspaceView(name: string, capability: string,
    query: Record<string, unknown>, shared: boolean) {
    const { data, error } = await this.client.rpc("save_workspace_view", {
      requested_name: name, requested_capability: capability,
      requested_query: query, requested_shared: shared,
    });
    throwIfSupabaseError(error, "No se pudo guardar la vista.");
    return String(data);
  }

  async createOperationalWorkItem(sourceType: string, sourceKey: string, title: string,
    detail: string, priority: "low" | "medium" | "high" | "critical", slaDueAt?: string) {
    const { data, error } = await this.client.rpc("create_operational_work_item", {
      requested_source_type: sourceType, requested_source_key: sourceKey,
      requested_title: title, requested_detail: detail, requested_priority: priority,
      requested_sla_due_at: slaDueAt ?? null,
    });
    throwIfSupabaseError(error, "No se pudo crear la tarea.");
    return String(data);
  }

  async completeOperationalWorkItem(itemId: string, outcome: string, version: number) {
    const { error } = await this.client.rpc("complete_operational_work_item", {
      requested_item_id: itemId, requested_outcome: outcome, requested_version: version,
    });
    throwIfSupabaseError(error, "No se pudo completar la tarea.");
  }

  async requestCollectionStrategyBacktest(name: string, configuration: Record<string, unknown>,
    startedOn: string, endedOn: string) {
    const { data, error } = await this.client.rpc("request_collection_strategy_backtest", {
      requested_name: name, requested_configuration: configuration,
      requested_started_on: startedOn, requested_ended_on: endedOn,
    });
    throwIfSupabaseError(error, "No se pudo solicitar el backtest.");
    return String(data);
  }

  async createCollectionStrategyExperiment(request: StrategyExperimentRequest) {
    const { data, error } = await this.client.rpc("create_collection_strategy_experiment", {
      requested_name: request.name, requested_hypothesis: request.hypothesis,
      requested_variants: request.variants, requested_metric: request.metric,
      requested_allocation: request.allocationPercent,
      requested_starts_at: request.startsAt, requested_ends_at: request.endsAt,
    });
    throwIfSupabaseError(error, "No se pudo iniciar el experimento.");
    return String(data);
  }

  async registerTrustedDevice(fingerprintHash: string, providerReference: string,
    displayName: string) {
    const { data, error } = await this.client.rpc("register_trusted_device", {
      requested_fingerprint_hash: fingerprintHash,
      requested_provider_reference: providerReference, requested_display_name: displayName,
    });
    throwIfSupabaseError(error, "No se pudo registrar el dispositivo.");
    return String(data);
  }

  async requestJustInTimeAccess(permission: string, reason: string, durationMinutes: number) {
    const { data, error } = await this.client.rpc("request_just_in_time_access", {
      requested_permission: permission, requested_reason: reason,
      requested_duration_minutes: durationMinutes,
    });
    throwIfSupabaseError(error, "No se pudo solicitar el acceso temporal.");
    return String(data);
  }

  async submitIntegrationApproval(name: string, providerKey: string,
    environment: "sandbox" | "production", capabilities: string[]) {
    const { data, error } = await this.client.rpc("submit_integration_approval", {
      requested_name: name, requested_provider_key: providerKey,
      requested_environment: environment, requested_capabilities: capabilities,
    });
    throwIfSupabaseError(error, "No se pudo solicitar la integración.");
    return String(data);
  }

  async configureRetentionPolicy(categoryDays: Record<string, number>, legalBasis: string) {
    const { data, error } = await this.client.rpc("configure_retention_policy", {
      requested_category_days: categoryDays, requested_legal_basis: legalBasis,
    });
    throwIfSupabaseError(error, "No se pudo enviar la política de retención.");
    return String(data);
  }

  async scheduleOperationalReport(name: string, type: string, recurrence: string,
    deliveryReference: string) {
    const { data, error } = await this.client.rpc("schedule_operational_report", {
      requested_name: name, requested_type: type, requested_recurrence: recurrence,
      requested_delivery_reference: deliveryReference,
    });
    throwIfSupabaseError(error, "No se pudo programar el reporte.");
    return String(data);
  }

  async configureFeatureFlagLifecycle(flagKey: string, successMetric: string, expiresAt: string) {
    const { error } = await this.client.rpc("configure_feature_flag_lifecycle", {
      requested_flag_key: flagKey, requested_success_metric: successMetric,
      requested_expires_at: expiresAt,
    });
    throwIfSupabaseError(error, "No se pudo configurar el ciclo de vida.");
  }

  async configureNotificationPreferences(channels: string[], eventTypes: string[],
    quietStart: string, quietEnd: string, timezone: string) {
    const { error } = await this.client.rpc("configure_notification_preferences", {
      requested_channels: channels, requested_event_types: eventTypes,
      requested_quiet_start: quietStart, requested_quiet_end: quietEnd,
      requested_timezone: timezone,
    });
    throwIfSupabaseError(error, "No se pudieron guardar las preferencias.");
  }

  async registerPushSubscriptionReference(providerReference: string, endpointHash: string,
    deviceLabel: string) {
    const { data, error } = await this.client.rpc("register_push_subscription_reference", {
      requested_provider_reference: providerReference, requested_endpoint_hash: endpointHash,
      requested_device_label: deviceLabel,
    });
    throwIfSupabaseError(error, "No se pudo registrar la suscripción push.");
    return String(data);
  }

  async configureFiscalCalendar(name: string, startsMonth: number, closeDay: number) {
    const { data, error } = await this.client.rpc("configure_fiscal_calendar", {
      requested_name: name, requested_starts_month: startsMonth,
      requested_close_day: closeDay,
    });
    throwIfSupabaseError(error, "No se pudo configurar el calendario fiscal.");
    return String(data);
  }

  async renewPresenceLease(capability: string, entityType?: string, entityId?: string) {
    const { data, error } = await this.client.rpc("renew_presence_lease", {
      requested_capability: capability, requested_entity_type: entityType ?? null,
      requested_entity_id: entityId ?? null,
    });
    throwIfSupabaseError(error, "No se pudo renovar la presencia.");
    return String(data);
  }

  async loadEnterpriseEvolutionConsole(): Promise<EnterpriseEvolutionConsole> {
    const { data, error } = await this.client.rpc("enterprise_evolution_console");
    throwIfSupabaseError(error, "No se pudo cargar la evolución empresarial.");
    const value = (data ?? {}) as Partial<EnterpriseEvolutionConsole>;
    return {
      computedAt: value.computedAt ?? new Date().toISOString(), roleWorkspaces: value.roleWorkspaces ?? [],
      bulkOperations: (value.bulkOperations ?? []).map((item) => ({ ...item,
        previewCount: Number(item.previewCount), previewAmount: Number(item.previewAmount) })),
      contactGuardrails: value.contactGuardrails ?? null,
      unidentifiedPayments: (value.unidentifiedPayments ?? []).map((item) => ({ ...item, amount: Number(item.amount) })),
      adjustments: (value.adjustments ?? []).map((item) => ({ ...item, amount: Number(item.amount) })),
      identityConnections: value.identityConnections ?? [],
      accessPolicies: (value.accessPolicies ?? []).map((item) => ({ ...item, riskThreshold: Number(item.riskThreshold) })),
      exports: value.exports ?? [], archives: value.archives ?? [], extensions: value.extensions ?? [], webhooks: value.webhooks ?? [],
      metrics: value.metrics ?? [], journeys: value.journeys ?? [],
      intelligence: (value.intelligence ?? []).map((item) => ({ ...item, sampleSize: Number(item.sampleSize) })),
    };
  }

  async configureEnterpriseCapability(capability: string, config: Record<string, unknown>) {
    const { data, error } = await this.client.rpc("configure_enterprise_capability", {
      requested_capability: capability, requested_config: config,
    });
    throwIfSupabaseError(error, "No se pudo guardar la configuración empresarial.");
    return String(data);
  }

  async requestEnterpriseOperation(operation: string, payload: Record<string, unknown>, idempotencyKey: string) {
    const { data, error } = await this.client.rpc("request_enterprise_operation", {
      requested_operation: operation, requested_payload: payload, requested_idempotency_key: idempotencyKey,
    });
    throwIfSupabaseError(error, "No se pudo solicitar la operación empresarial.");
    return String(data);
  }

  async transitionBulkOperation(operationId: string, action: "submit" | "approve" | "undo") {
    const { error } = await this.client.rpc("transition_bulk_operation", {
      requested_id: operationId, requested_action: action,
    });
    throwIfSupabaseError(error, "No se pudo cambiar la operación masiva.");
  }

  async decideEnterpriseRequest(type: "financial_adjustment" | "protected_export" | "cold_storage",
    requestId: string, decision: "approve" | "reject") {
    const { error } = await this.client.rpc("decide_enterprise_request", {
      requested_type: type, requested_id: requestId, requested_decision: decision,
    });
    throwIfSupabaseError(error, "No se pudo decidir la solicitud empresarial.");
  }

  async loadStrategicExpansionConsole(): Promise<StrategicExpansionConsole> {
    const { data, error } = await this.client.rpc("strategic_expansion_console");
    throwIfSupabaseError(error, "No se pudo cargar la expansión estratégica.");
    const value = (data ?? {}) as Partial<StrategicExpansionConsole>;
    return {
      computedAt: value.computedAt ?? new Date().toISOString(), cases: (value.cases ?? []).map((item) => ({ ...item, riskScore: item.riskScore == null ? null : Number(item.riskScore) })),
      relationships: (value.relationships ?? []).map((item) => ({ ...item, confidence: Number(item.confidence) })), visits: value.visits ?? [], connectors: value.connectors ?? [], communications: value.communications ?? [],
      financial: (value.financial ?? []).map((item) => ({ ...item, amount: item.amount == null ? null : Number(item.amount) })),
      intelligence: (value.intelligence ?? []).map((item) => ({ ...item, qualityScore: item.qualityScore == null ? null : Number(item.qualityScore) })),
      simulations: value.simulations ?? [], privacyControls: value.privacyControls ?? [], securityOperations: value.securityOperations ?? [],
      workforcePlans: value.workforcePlans ?? [], productRecords: value.productRecords ?? [], accessibility: value.accessibility ?? null,
    };
  }

  async configureStrategicCapability(capability: string, config: Record<string, unknown>) {
    const { data, error } = await this.client.rpc("configure_strategic_capability", { requested_capability: capability, requested_config: config });
    throwIfSupabaseError(error, "No se pudo configurar la capacidad estratégica.");
    return String(data);
  }

  async requestStrategicOperation(operation: string, payload: Record<string, unknown>, idempotencyKey: string) {
    const { data, error } = await this.client.rpc("request_strategic_operation", { requested_operation: operation, requested_payload: payload, requested_idempotency_key: idempotencyKey });
    throwIfSupabaseError(error, "No se pudo solicitar la operación estratégica.");
    return String(data);
  }

  async decideStrategicRequest(type: "financial" | "privacy_security", requestId: string, decision: "approve" | "reject") {
    const { error } = await this.client.rpc("decide_strategic_request", { requested_type: type, requested_id: requestId, requested_decision: decision });
    throwIfSupabaseError(error, "No se pudo decidir la solicitud estratégica.");
  }

  async loadNextEvolutionConsole(): Promise<NextEvolutionConsole> {
    const { data, error } = await this.client.rpc("next_evolution_console");
    throwIfSupabaseError(error, "No se pudo cargar el siguiente centro de evolución.");
    const value = (data ?? {}) as Partial<NextEvolutionConsole>;
    const executive = value.executive ?? { overdueCount: 0, overdueAmount: 0, openInvoices: 0, openAlerts: 0, pendingApprovals: 0, openCases: 0 };
    return { computedAt: value.computedAt ?? new Date().toISOString(), executive: Object.fromEntries(Object.entries(executive).map(([key, amount]) => [key, Number(amount)])) as NextEvolutionConsole["executive"],
      approvals: value.approvals ?? [], cases: (value.cases ?? []).map((item) => ({ ...item, events: Number(item.events), riskScore: item.riskScore == null ? null : Number(item.riskScore) })), activations: value.activations ?? [], recommendations: (value.recommendations ?? []).map((item) => ({ ...item, confidence: Number(item.confidence) })), alerts: value.alerts ?? [],
      policies: (value.policies ?? []).map((item) => ({ ...item, version: Number(item.version) })), quality: value.quality ?? [], forecasts: (value.forecasts ?? []).map((item) => ({ ...item, lower: item.lower == null ? null : Number(item.lower), expected: item.expected == null ? null : Number(item.expected), upper: item.upper == null ? null : Number(item.upper), confidence: item.confidence == null ? null : Number(item.confidence) })),
      fieldSync: (value.fieldSync ?? []).map((item) => ({ ...item, operationCount: Number(item.operationCount) })), incidents: (value.incidents ?? []).map((item) => ({ ...item, events: Number(item.events) })), models: value.models ?? [], integrations: value.integrations ?? [],
      countries: (value.countries ?? []).map((item) => ({ ...item, version: Number(item.version) })), profitability: (value.profitability ?? []).map((item) => ({ ...item, recovered: Number(item.recovered), cost: Number(item.cost), contribution: Number(item.contribution) })), accessibilityAudits: value.accessibilityAudits ?? [] };
  }

  async configureNextEvolution(capability: string, config: Record<string, unknown>) {
    const { data, error } = await this.client.rpc("configure_next_evolution", { requested_capability: capability, requested_config: config });
    throwIfSupabaseError(error, "No se pudo configurar la siguiente evolución."); return String(data);
  }

  async requestNextEvolution(operation: string, payload: Record<string, unknown>, idempotencyKey: string) {
    const { data, error } = await this.client.rpc("request_next_evolution", { requested_operation: operation, requested_payload: payload, requested_idempotency_key: idempotencyKey });
    throwIfSupabaseError(error, "No se pudo solicitar la siguiente evolución."); return String(data);
  }

  async decideNextEvolution(type: "activation" | "policy" | "model" | "marketplace" | "country" | "forecast", requestId: string, decision: "approve" | "reject") {
    const { error } = await this.client.rpc("decide_next_evolution", { requested_type: type, requested_id: requestId, requested_decision: decision });
    throwIfSupabaseError(error, "No se pudo decidir la solicitud de evolución.");
  }
}
