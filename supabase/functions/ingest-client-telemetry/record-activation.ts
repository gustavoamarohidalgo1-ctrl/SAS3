import { errorMessage, logEvent } from "../_shared/observability.ts";

export interface ActivationRpcClient {
  rpc(
    name: string,
    args?: Record<string, unknown>,
  ): Promise<{ data: unknown; error: unknown }>;
}

// Persistencia best-effort del embudo de activación: la ingesta ya aceptó el
// evento (cuota y contrato validados), un fallo aquí solo se registra en logs.
export async function recordActivationEvent(
  userClient: ActivationRpcClient,
  createAdminClient: () => ActivationRpcClient,
  telemetry: { capability: string; event: string },
  context: { requestId: string; deploymentRegion: string },
) {
  try {
    const { data: organizationId, error: organizationError } =
      await userClient.rpc("current_organization_id");
    if (organizationError || typeof organizationId !== "string") {
      throw new Error("No se pudo resolver la organización.");
    }
    const { error } = await createAdminClient().rpc(
      "record_activation_event",
      {
        organization_id: organizationId,
        event_name: telemetry.event,
        capability: telemetry.capability,
      },
    );
    if (error) throw new Error("No se pudo agregar el evento de activación.");
  } catch (error) {
    logEvent("warn", "client.activation_persist_failed", {
      requestId: context.requestId,
      deploymentRegion: context.deploymentRegion,
      reason: errorMessage(error),
    });
  }
}
