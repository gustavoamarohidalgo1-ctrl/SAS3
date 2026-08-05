import type { OperationalPlatformGateway } from "../../domain/contracts/OperationalPlatform";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SupabaseOperationalPlatformGateway } from "./SupabaseOperationalPlatformGateway";

export function attachOperationalPlatformGateway(
  target: OperationalPlatformGateway,
  client: SupabaseClient,
) {
  const source = new SupabaseOperationalPlatformGateway(client);
  Object.assign(target, {
    loadOperationalImprovementConsole: () => source.loadOperationalImprovementConsole(),
    saveWorkspaceView: (...args: Parameters<NonNullable<OperationalPlatformGateway["saveWorkspaceView"]>>) => source.saveWorkspaceView(...args),
    createOperationalWorkItem: (...args: Parameters<NonNullable<OperationalPlatformGateway["createOperationalWorkItem"]>>) => source.createOperationalWorkItem(...args),
    completeOperationalWorkItem: (...args: Parameters<NonNullable<OperationalPlatformGateway["completeOperationalWorkItem"]>>) => source.completeOperationalWorkItem(...args),
    requestCollectionStrategyBacktest: (...args: Parameters<NonNullable<OperationalPlatformGateway["requestCollectionStrategyBacktest"]>>) => source.requestCollectionStrategyBacktest(...args),
    createCollectionStrategyExperiment: (...args: Parameters<NonNullable<OperationalPlatformGateway["createCollectionStrategyExperiment"]>>) => source.createCollectionStrategyExperiment(...args),
    registerTrustedDevice: (...args: Parameters<NonNullable<OperationalPlatformGateway["registerTrustedDevice"]>>) => source.registerTrustedDevice(...args),
    requestJustInTimeAccess: (...args: Parameters<NonNullable<OperationalPlatformGateway["requestJustInTimeAccess"]>>) => source.requestJustInTimeAccess(...args),
    submitIntegrationApproval: (...args: Parameters<NonNullable<OperationalPlatformGateway["submitIntegrationApproval"]>>) => source.submitIntegrationApproval(...args),
    configureRetentionPolicy: (...args: Parameters<NonNullable<OperationalPlatformGateway["configureRetentionPolicy"]>>) => source.configureRetentionPolicy(...args),
    scheduleOperationalReport: (...args: Parameters<NonNullable<OperationalPlatformGateway["scheduleOperationalReport"]>>) => source.scheduleOperationalReport(...args),
    configureFeatureFlagLifecycle: (...args: Parameters<NonNullable<OperationalPlatformGateway["configureFeatureFlagLifecycle"]>>) => source.configureFeatureFlagLifecycle(...args),
    configureNotificationPreferences: (...args: Parameters<NonNullable<OperationalPlatformGateway["configureNotificationPreferences"]>>) => source.configureNotificationPreferences(...args),
    registerPushSubscriptionReference: (...args: Parameters<NonNullable<OperationalPlatformGateway["registerPushSubscriptionReference"]>>) => source.registerPushSubscriptionReference(...args),
    configureFiscalCalendar: (...args: Parameters<NonNullable<OperationalPlatformGateway["configureFiscalCalendar"]>>) => source.configureFiscalCalendar(...args),
    renewPresenceLease: (...args: Parameters<NonNullable<OperationalPlatformGateway["renewPresenceLease"]>>) => source.renewPresenceLease(...args),
    loadEnterpriseEvolutionConsole: () => source.loadEnterpriseEvolutionConsole(),
    configureEnterpriseCapability: (...args: Parameters<NonNullable<OperationalPlatformGateway["configureEnterpriseCapability"]>>) => source.configureEnterpriseCapability(...args),
    requestEnterpriseOperation: (...args: Parameters<NonNullable<OperationalPlatformGateway["requestEnterpriseOperation"]>>) => source.requestEnterpriseOperation(...args),
    transitionBulkOperation: (...args: Parameters<NonNullable<OperationalPlatformGateway["transitionBulkOperation"]>>) => source.transitionBulkOperation(...args),
    decideEnterpriseRequest: (...args: Parameters<NonNullable<OperationalPlatformGateway["decideEnterpriseRequest"]>>) => source.decideEnterpriseRequest(...args),
    loadStrategicExpansionConsole: () => source.loadStrategicExpansionConsole(),
    configureStrategicCapability: (...args: Parameters<NonNullable<OperationalPlatformGateway["configureStrategicCapability"]>>) => source.configureStrategicCapability(...args),
    requestStrategicOperation: (...args: Parameters<NonNullable<OperationalPlatformGateway["requestStrategicOperation"]>>) => source.requestStrategicOperation(...args),
    decideStrategicRequest: (...args: Parameters<NonNullable<OperationalPlatformGateway["decideStrategicRequest"]>>) => source.decideStrategicRequest(...args),
    loadNextEvolutionConsole: () => source.loadNextEvolutionConsole(),
    configureNextEvolution: (...args: Parameters<NonNullable<OperationalPlatformGateway["configureNextEvolution"]>>) => source.configureNextEvolution(...args),
    requestNextEvolution: (...args: Parameters<NonNullable<OperationalPlatformGateway["requestNextEvolution"]>>) => source.requestNextEvolution(...args),
    decideNextEvolution: (...args: Parameters<NonNullable<OperationalPlatformGateway["decideNextEvolution"]>>) => source.decideNextEvolution(...args),
  } satisfies OperationalPlatformGateway);
}
