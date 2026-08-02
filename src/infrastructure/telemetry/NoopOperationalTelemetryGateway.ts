import type { OperationalTelemetryGateway } from "../../domain/contracts/OperationalTelemetryGateway";

export class NoopOperationalTelemetryGateway
  implements OperationalTelemetryGateway
{
  async recordCapabilityError(): Promise<void> {
    // El piloto local no envía telemetría fuera del dispositivo.
  }

  async recordOperationFailure(): Promise<void> {
    // El piloto local no envía telemetría fuera del dispositivo.
  }

  async recordActivationEvent(): Promise<void> {
    // El piloto local no envía telemetría fuera del dispositivo.
  }

  async recordWebVital(): Promise<void> {
    // El piloto local no envía telemetría fuera del dispositivo.
  }
}
