import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ActivationEventName,
  OperationalTelemetryGateway,
} from "../../domain/contracts/OperationalTelemetryGateway";

export class SupabaseOperationalTelemetryGateway
  implements OperationalTelemetryGateway
{
  constructor(
    private readonly client: SupabaseClient,
    private readonly releaseId: string,
  ) {}

  async recordCapabilityError(capability: string): Promise<void> {
    const { error } = await this.client.functions.invoke(
      "ingest-client-telemetry",
      {
        body: { capability, releaseId: this.releaseId },
      },
    );
    if (error) throw error;
  }

  async recordOperationFailure(event: {
    capability: string;
    code: string;
    operationId: string;
    retriable: boolean;
  }): Promise<void> {
    const { error } = await this.client.functions.invoke(
      "ingest-client-telemetry",
      {
        body: {
          type: "operation-error",
          releaseId: this.releaseId,
          ...event,
        },
      },
    );
    if (error) throw error;
  }

  async recordActivationEvent(event: {
    capability: string;
    event: ActivationEventName;
    operationId: string;
  }): Promise<void> {
    const { error } = await this.client.functions.invoke(
      "ingest-client-telemetry",
      {
        body: {
          type: "activation",
          releaseId: this.releaseId,
          ...event,
        },
      },
    );
    if (error) throw error;
  }

  async recordWebVital(metric: {
    name: "CLS" | "INP" | "LCP";
    value: number;
    rating: "good" | "needs-improvement" | "poor";
    navigationType: string;
    capability: string;
  }): Promise<void> {
    const { error } = await this.client.functions.invoke(
      "ingest-client-telemetry",
      {
        body: { type: "web-vital", releaseId: this.releaseId, ...metric },
      },
    );
    if (error) throw error;
  }
}
