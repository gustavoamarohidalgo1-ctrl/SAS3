import type { ActivationEventName } from "./OperationalTelemetryGateway";

export interface ActivationFunnelEntry {
  /** Día agregado en UTC (YYYY-MM-DD). */
  day: string;
  event: ActivationEventName;
  count: number;
}

export interface ActivationFunnel {
  entries: ActivationFunnelEntry[];
}

/**
 * Puerto de lectura del embudo de activación del piloto, agregado por día
 * y organización en el backend autoritativo.
 */
export interface ActivationFunnelGateway {
  loadActivationFunnel(days?: number): Promise<ActivationFunnel>;
}
