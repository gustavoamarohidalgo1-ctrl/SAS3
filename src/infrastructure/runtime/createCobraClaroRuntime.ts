import type { CobraClaroRuntime } from "../../application/providers/CobraClaroProvider";
import type { CobraClaroRepository } from "../../domain/contracts/CobraClaroRepository";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getCobraClaroRepository } from "../persistence/repositoryFactory";
import { SupabaseCobraClaroGateway } from "../supabase/SupabaseCobraClaroGateway";
import { SupabaseIdentityGateway } from "../supabase/SupabaseIdentityGateway";
import { SupabaseWorkspaceCommandGateway } from "../supabase/SupabaseWorkspaceCommandGateway";
import { SupabaseApiClientGateway } from "../supabase/SupabaseApiClientGateway";
import { SupabaseSubscriptionGateway } from "../supabase/SupabaseSubscriptionGateway";
import { SupabaseOrganizationGateway } from "../supabase/SupabaseOrganizationGateway";
import { getSupabaseClient } from "../supabase/client";
import { buildEnvironment } from "../../config/env";
import { NoopOperationalTelemetryGateway } from "../telemetry/NoopOperationalTelemetryGateway";
import { SupabaseOperationalTelemetryGateway } from "../telemetry/SupabaseOperationalTelemetryGateway";
import type { DataRegion } from "../../domain/models";
import { configuredDataRegion } from "./deploymentConfig";
import type { ApplicationMode } from "../../domain/contracts/RuntimeConfig";
import { RuntimeConfigurationError } from "./RuntimeConfigurationError";

export function createCobraClaroRuntime(
  client: SupabaseClient | null = getSupabaseClient(),
  localRepository?: CobraClaroRepository,
  releaseId = buildEnvironment.releaseId ?? "development",
  deploymentDataRegion: DataRegion | null = configuredDataRegion(),
  applicationMode: ApplicationMode = client ? "production" : "demo",
): CobraClaroRuntime {
  if (applicationMode === "demo") {
    return {
      mode: "local",
      repository: localRepository ?? getCobraClaroRepository(),
      telemetryGateway: new NoopOperationalTelemetryGateway(),
    };
  }
  if (!client) {
    throw new RuntimeConfigurationError(
      "backend_configuration_missing",
      "El runtime de producción exige VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY.",
    );
  }
  if (!releaseId || releaseId === "development") {
    throw new RuntimeConfigurationError(
      "release_id_invalid",
      "VITE_RELEASE_ID debe identificar un artefacto inmutable en producción.",
    );
  }
  if (!deploymentDataRegion) {
    throw new RuntimeConfigurationError(
      "data_region_missing",
      "VITE_DATA_REGION es obligatorio para el runtime Supabase.",
    );
  }

  return {
    mode: "supabase",
    identityGateway: new SupabaseIdentityGateway(client),
    queryGateway: new SupabaseCobraClaroGateway(client),
    commandGateway: new SupabaseWorkspaceCommandGateway(client),
    apiClientGateway: new SupabaseApiClientGateway(client),
    subscriptionGateway: new SupabaseSubscriptionGateway(client),
    organizationGateway: new SupabaseOrganizationGateway(
      client,
      deploymentDataRegion,
    ),
    telemetryGateway: new SupabaseOperationalTelemetryGateway(
      client,
      releaseId,
    ),
  };
}
