import type {
  ActivationFunnel,
  ActivationFunnelEntry,
} from "../../domain/contracts/ActivationFunnelGateway";
import {
  activationEventNames,
  type ActivationEventName,
} from "../../domain/contracts/OperationalTelemetryGateway";

const allowedEvents = new Set<string>(activationEventNames);

export function mapActivationFunnel(rows: unknown): ActivationFunnel {
  if (!Array.isArray(rows)) return { entries: [] };
  const entries: ActivationFunnelEntry[] = [];
  for (const value of rows) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const row = value as Record<string, unknown>;
    const count = Number(row.event_count);
    if (
      typeof row.day !== "string" ||
      typeof row.event_name !== "string" ||
      !allowedEvents.has(row.event_name) ||
      !Number.isInteger(count) ||
      count < 0
    ) {
      continue;
    }
    entries.push({
      day: row.day,
      event: row.event_name as ActivationEventName,
      count,
    });
  }
  return { entries };
}
