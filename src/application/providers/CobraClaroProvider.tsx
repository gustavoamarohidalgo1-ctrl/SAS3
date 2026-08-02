import type { ReactNode } from "react";
import type { IdentityGateway } from "../../domain/contracts/IdentityGateway";
import type { CobraClaroRepository } from "../../domain/contracts/CobraClaroRepository";
import type {
  WorkspaceCommandGateway,
  WorkspaceQueryGateway,
} from "../../domain/contracts/WorkspaceGateway";
import type { ApiClientGateway } from "../../domain/contracts/ApiClientGateway";
import type { OperationalTelemetryGateway } from "../../domain/contracts/OperationalTelemetryGateway";
import type { SubscriptionGateway } from "../../domain/contracts/SubscriptionGateway";
import type { OrganizationGateway } from "../../domain/contracts/OrganizationGateway";
import { LocalCobraClaroProvider } from "./LocalCobraClaroProvider";
import { SupabaseCobraClaroProvider } from "./SupabaseCobraClaroProvider";

export type CobraClaroRuntime =
  | {
      mode: "local";
      repository: CobraClaroRepository;
      telemetryGateway: OperationalTelemetryGateway;
    }
  | {
      mode: "supabase";
      identityGateway: IdentityGateway;
      queryGateway: WorkspaceQueryGateway;
      commandGateway: WorkspaceCommandGateway;
      apiClientGateway: ApiClientGateway;
      subscriptionGateway: SubscriptionGateway;
      organizationGateway: OrganizationGateway;
      telemetryGateway: OperationalTelemetryGateway;
    };

export function CobraClaroProvider({
  children,
  runtime,
}: {
  children: ReactNode;
  runtime: CobraClaroRuntime;
}) {
  if (runtime.mode === "local") {
    return (
      <LocalCobraClaroProvider repository={runtime.repository}>
        {children}
      </LocalCobraClaroProvider>
    );
  }

  return (
    <SupabaseCobraClaroProvider
      identityGateway={runtime.identityGateway}
      queryGateway={runtime.queryGateway}
      commandGateway={runtime.commandGateway}
      apiClientGateway={runtime.apiClientGateway}
      subscriptionGateway={runtime.subscriptionGateway}
      organizationGateway={runtime.organizationGateway}
    >
      {children}
    </SupabaseCobraClaroProvider>
  );
}

// Stable public entry point for providers and consumers.
// eslint-disable-next-line react-refresh/only-export-components
export { useCobraClaro } from "./CobraClaroContext";
