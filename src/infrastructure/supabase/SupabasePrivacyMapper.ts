import type {
  PrivacyIncidentItem,
  PrivacyRequestItem,
  PrivacyWorkQueue,
} from "../../domain/contracts/WorkspaceGateway";

type Row = Record<string, unknown>;
const requestStatuses = new Set(["open", "reviewing", "completed", "rejected"]);
const requestTypes = new Set([
  "access", "correction", "deletion", "opposition", "portability", "export",
]);
const incidentStatuses = new Set([
  "investigating", "contained", "reported", "closed",
]);

function row(value: unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("La cola de privacidad no tiene un formato válido.");
  }
  return value as Row;
}

function optionalString(value: unknown) {
  return value == null ? undefined : String(value);
}

function mapRequest(value: unknown): PrivacyRequestItem {
  const item = row(value);
  const status = String(item.status);
  const type = String(item.type);
  if (!requestStatuses.has(status) || !requestTypes.has(type)) {
    throw new Error("La solicitud de privacidad no tiene un estado válido.");
  }
  return {
    id: String(item.id),
    type: type as PrivacyRequestItem["type"],
    status: status as PrivacyRequestItem["status"],
    dueAt: String(item.dueAt),
    createdAt: String(item.createdAt),
    clientId: String(item.clientId),
    clientName: String(item.clientName ?? "Titular sin nombre"),
    identityVerifiedAt: optionalString(item.identityVerifiedAt),
    responseNote: optionalString(item.responseNote),
  };
}

function mapIncident(value: unknown): PrivacyIncidentItem {
  const item = row(value);
  const status = String(item.status);
  if (!incidentStatuses.has(status)) {
    throw new Error("El incidente de privacidad no tiene un estado válido.");
  }
  return {
    id: String(item.id),
    summary: String(item.summary),
    status: status as PrivacyIncidentItem["status"],
    detectedAt: String(item.detectedAt),
    notificationDueAt: String(item.notificationDueAt),
    reportedToAnpdAt: optionalString(item.reportedToAnpdAt),
    notifiedSubjectsAt: optionalString(item.notifiedSubjectsAt),
  };
}

export function mapPrivacyWorkQueue(value: unknown): PrivacyWorkQueue {
  const queue = row(value);
  if (!Array.isArray(queue.requests) || !Array.isArray(queue.incidents)) {
    throw new Error("La cola de privacidad no tiene un formato válido.");
  }
  return {
    requests: queue.requests.map(mapRequest),
    incidents: queue.incidents.map(mapIncident),
  };
}
