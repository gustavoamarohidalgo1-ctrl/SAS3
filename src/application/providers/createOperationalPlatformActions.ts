import type { WorkspaceCommandGateway } from "../../domain/contracts/WorkspaceGateway";

function createStrategicExpansionActions(gateway: WorkspaceCommandGateway) {
  return {
    loadStrategicExpansionConsole: gateway.loadStrategicExpansionConsole?.bind(gateway),
    configureStrategicCapability: gateway.configureStrategicCapability?.bind(gateway),
    requestStrategicOperation: gateway.requestStrategicOperation?.bind(gateway),
    decideStrategicRequest: gateway.decideStrategicRequest?.bind(gateway),
    loadNextEvolutionConsole: gateway.loadNextEvolutionConsole?.bind(gateway),
    configureNextEvolution: gateway.configureNextEvolution?.bind(gateway),
    requestNextEvolution: gateway.requestNextEvolution?.bind(gateway),
    decideNextEvolution: gateway.decideNextEvolution?.bind(gateway),
  };
}

export function createOperationalPlatformActions(gateway: WorkspaceCommandGateway) {
  return {
    loadOperationalImprovementConsole: gateway.loadOperationalImprovementConsole?.bind(gateway),
    saveWorkspaceView: gateway.saveWorkspaceView?.bind(gateway),
    createOperationalWorkItem: gateway.createOperationalWorkItem?.bind(gateway),
    completeOperationalWorkItem: gateway.completeOperationalWorkItem?.bind(gateway),
    requestCollectionStrategyBacktest: gateway.requestCollectionStrategyBacktest?.bind(gateway),
    createCollectionStrategyExperiment: gateway.createCollectionStrategyExperiment?.bind(gateway),
    registerTrustedDevice: gateway.registerTrustedDevice?.bind(gateway),
    requestJustInTimeAccess: gateway.requestJustInTimeAccess?.bind(gateway),
    submitIntegrationApproval: gateway.submitIntegrationApproval?.bind(gateway),
    configureRetentionPolicy: gateway.configureRetentionPolicy?.bind(gateway),
    scheduleOperationalReport: gateway.scheduleOperationalReport?.bind(gateway),
    configureFeatureFlagLifecycle: gateway.configureFeatureFlagLifecycle?.bind(gateway),
    configureNotificationPreferences: gateway.configureNotificationPreferences?.bind(gateway),
    registerPushSubscriptionReference: gateway.registerPushSubscriptionReference?.bind(gateway),
    configureFiscalCalendar: gateway.configureFiscalCalendar?.bind(gateway),
    renewPresenceLease: gateway.renewPresenceLease?.bind(gateway),
    loadEnterpriseEvolutionConsole: gateway.loadEnterpriseEvolutionConsole?.bind(gateway),
    configureEnterpriseCapability: gateway.configureEnterpriseCapability?.bind(gateway),
    requestEnterpriseOperation: gateway.requestEnterpriseOperation?.bind(gateway),
    transitionBulkOperation: gateway.transitionBulkOperation?.bind(gateway),
    decideEnterpriseRequest: gateway.decideEnterpriseRequest?.bind(gateway),
    ...createStrategicExpansionActions(gateway),
  };
}
