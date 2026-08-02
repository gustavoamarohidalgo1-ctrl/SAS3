import {
  apiClientScopes,
  type ApiClient,
  type ApiClientGateway,
  type ApiClientScope,
  type ApiClientSecret,
} from "../../../domain/contracts/ApiClientGateway";

export interface CreateApiClientInput {
  name: string;
  environment: "sandbox" | "production";
  contactName: string;
  contactEmail: string;
  scopes: ApiClientScope[];
  requestsPerMinute: number;
  validityDays: number;
}

export function listApiClients(gateway: ApiClientGateway) {
  return gateway.list();
}

export function createApiClient(
  gateway: ApiClientGateway,
  input: CreateApiClientInput,
  now: Date,
): Promise<ApiClientSecret> {
  const name = input.name.trim();
  const contactName = input.contactName.trim();
  const contactEmail = input.contactEmail.trim().toLowerCase();
  const scopes = [...new Set(input.scopes)];
  if (name.length < 3 || name.length > 100) {
    throw new Error("El nombre debe contener entre 3 y 100 caracteres.");
  }
  if (!["sandbox", "production"].includes(input.environment)) {
    throw new Error("El entorno del integrador no es válido.");
  }
  if (contactName.length < 3 || contactName.length > 100) {
    throw new Error("El contacto debe contener entre 3 y 100 caracteres.");
  }
  if (
    contactEmail.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(contactEmail)
  ) {
    throw new Error("Ingresa un correo de contacto válido.");
  }
  if (
    scopes.length === 0 ||
    scopes.some((scope) => !apiClientScopes.includes(scope))
  ) {
    throw new Error("Selecciona al menos un scope válido.");
  }
  if (
    !Number.isInteger(input.requestsPerMinute) ||
    input.requestsPerMinute < 10 ||
    input.requestsPerMinute > 3000
  ) {
    throw new Error("La cuota debe estar entre 10 y 3000 por minuto.");
  }
  if (
    !Number.isInteger(input.validityDays) ||
    input.validityDays < 1 ||
    input.validityDays > 366
  ) {
    throw new Error("La vigencia debe estar entre 1 y 366 días.");
  }
  const expiresAt = new Date(now);
  expiresAt.setUTCDate(expiresAt.getUTCDate() + input.validityDays);
  return gateway.create({
    name,
    environment: input.environment,
    contactName,
    contactEmail,
    scopes,
    requestsPerMinute: input.requestsPerMinute,
    expiresAt: expiresAt.toISOString(),
  });
}

export function rotateApiClient(
  gateway: ApiClientGateway,
  apiClient: Pick<ApiClient, "id" | "revokedAt" | "expiresAt">,
  now: Date,
) {
  if (apiClient.revokedAt || apiClient.expiresAt <= now.toISOString()) {
    throw new Error("Solo se puede rotar una credencial activa.");
  }
  return gateway.rotate(apiClient.id);
}

export function revokeApiClient(
  gateway: ApiClientGateway,
  apiClient: Pick<ApiClient, "id" | "revokedAt">,
) {
  if (apiClient.revokedAt) return Promise.resolve();
  return gateway.revoke(apiClient.id);
}
