import type { ApplicationMode } from "../domain/contracts/RuntimeConfig";
import { buildEnvironment } from "../config/env";

function applicationMode(): ApplicationMode {
  const configured = buildEnvironment.applicationMode;
  if (configured === "demo" || configured === "production") return configured;
  return buildEnvironment.development ? "demo" : "production";
}

export function assertDemoDeploymentAllowed({
  mode,
  productionBuild,
  hostname,
  explicitlyAllowed,
}: {
  mode: ApplicationMode;
  productionBuild: boolean;
  hostname: string;
  explicitlyAllowed: boolean;
}) {
  const localHostname =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1";
  if (
    mode === "demo" &&
    productionBuild &&
    !localHostname &&
    !explicitlyAllowed
  ) {
    throw new Error(
      "Un build de producción no puede publicar el runtime demo sin " +
        "VITE_ALLOW_DEPLOYED_DEMO=true.",
    );
  }
}

export const runtimeConfig = {
  applicationMode: applicationMode(),
  supabaseConfigured: Boolean(
    buildEnvironment.supabaseUrl && buildEnvironment.supabasePublishableKey,
  ),
} as const;
