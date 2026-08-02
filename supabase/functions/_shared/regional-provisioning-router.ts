export type ProvisioningCountryCode = "PE" | "CO" | "EC" | "CL" | "MX";
export type ProvisioningDataRegion =
  | "south-america-west"
  | "north-america";

export type OrganizationProvisioningRequest = {
  idempotencyKey: string;
  name: string;
  countryCode: ProvisioningCountryCode;
  taxId: string;
  ownerUserId: string;
  ownerFullName: string;
};

export type OrganizationProvisioningResult = {
  organizationId: string;
  countryCode: ProvisioningCountryCode;
  dataRegion: ProvisioningDataRegion;
  duplicate: boolean;
  currency?: string;
  timezone?: string;
  provisionedAt: string;
};

type RegionalProject = {
  url: string;
  serviceRoleKey: string;
};

export type RegionalProjectDirectory = Record<
  ProvisioningDataRegion,
  RegionalProject
>;

type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

const countryConfiguration: Record<
  ProvisioningCountryCode,
  {
    dataRegion: ProvisioningDataRegion;
    currency: string;
    timezone: string;
  }
> = {
  PE: {
    dataRegion: "south-america-west",
    currency: "PEN",
    timezone: "America/Lima",
  },
  CO: {
    dataRegion: "south-america-west",
    currency: "COP",
    timezone: "America/Bogota",
  },
  EC: {
    dataRegion: "south-america-west",
    currency: "USD",
    timezone: "America/Guayaquil",
  },
  CL: {
    dataRegion: "south-america-west",
    currency: "CLP",
    timezone: "America/Santiago",
  },
  MX: {
    dataRegion: "north-america",
    currency: "MXN",
    timezone: "America/Mexico_City",
  },
};
const requestKeys = [
  "idempotencyKey",
  "name",
  "countryCode",
  "taxId",
  "ownerUserId",
  "ownerFullName",
] as const;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const idempotencyPattern = /^[a-z0-9][a-z0-9._-]{7,127}$/u;
const maximumBodyBytes = 8 * 1024;
const maximumResponseBytes = 64 * 1024;

export class RegionalProvisioningError extends Error {
  constructor(
    public readonly code: string,
    public readonly httpStatus: number,
    message: string,
  ) {
    super(message);
    this.name = "RegionalProvisioningError";
  }
}

function fail(
  code: string,
  httpStatus: number,
  message: string,
): never {
  throw new RegionalProvisioningError(code, httpStatus, message);
}

function nonEmptyString(
  value: unknown,
  label: string,
  minimum: number,
  maximum: number,
): string {
  if (typeof value !== "string") {
    fail("invalid_request", 400, `${label} no es válido.`);
  }
  const normalized = value.trim();
  if (normalized.length < minimum || normalized.length > maximum) {
    fail("invalid_request", 400, `${label} no es válido.`);
  }
  return normalized;
}

function safeProjectUrl(value: unknown, label: string): string {
  if (typeof value !== "string") {
    fail("invalid_configuration", 500, `${label} no es válido.`);
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    fail("invalid_configuration", 500, `${label} no es válido.`);
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    fail(
      "invalid_configuration",
      500,
      `${label} debe usar HTTPS sin credenciales ni parámetros.`,
    );
  }
  return url.href.replace(/\/$/u, "");
}

function configurationSecret(value: unknown, label: string): string {
  if (typeof value !== "string") {
    fail("invalid_configuration", 500, `${label} no es válido.`);
  }
  const normalized = value.trim();
  if (normalized.length < 20 || normalized.length > 4096) {
    fail("invalid_configuration", 500, `${label} no es válido.`);
  }
  return normalized;
}

export function dataRegionForCountry(
  countryCode: ProvisioningCountryCode,
): ProvisioningDataRegion {
  return countryConfiguration[countryCode].dataRegion;
}

export function parseProvisioningRequest(
  value: unknown,
): OrganizationProvisioningRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail("invalid_request", 400, "El body no es un objeto.");
  }
  const input = value as Record<string, unknown>;
  const keys = Object.keys(input);
  if (
    keys.length !== requestKeys.length ||
    keys.some((key) => !requestKeys.includes(
      key as (typeof requestKeys)[number],
    ))
  ) {
    fail(
      "invalid_request",
      400,
      "El body contiene campos faltantes o no permitidos.",
    );
  }
  const idempotencyKey = nonEmptyString(
    input.idempotencyKey,
    "idempotencyKey",
    8,
    128,
  );
  if (!idempotencyPattern.test(idempotencyKey)) {
    fail("invalid_request", 400, "idempotencyKey no es válido.");
  }
  const countryCode = nonEmptyString(
    input.countryCode,
    "countryCode",
    2,
    2,
  ) as ProvisioningCountryCode;
  if (!(countryCode in countryConfiguration)) {
    fail("invalid_request", 400, "countryCode no está soportado.");
  }
  const ownerUserId = nonEmptyString(
    input.ownerUserId,
    "ownerUserId",
    36,
    36,
  );
  if (!uuidPattern.test(ownerUserId)) {
    fail("invalid_request", 400, "ownerUserId no es válido.");
  }
  return {
    idempotencyKey,
    name: nonEmptyString(input.name, "name", 3, 200),
    countryCode,
    taxId: nonEmptyString(input.taxId, "taxId", 3, 100),
    ownerUserId,
    ownerFullName: nonEmptyString(
      input.ownerFullName,
      "ownerFullName",
      3,
      150,
    ),
  };
}

export function parseRegionalProjectDirectory(
  raw: string | undefined,
): RegionalProjectDirectory {
  if (!raw) {
    fail(
      "invalid_configuration",
      500,
      "Falta el directorio regional de provisioning.",
    );
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    fail("invalid_configuration", 500, "El directorio regional no es JSON.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail("invalid_configuration", 500, "El directorio regional no es válido.");
  }
  const directory = value as Record<string, unknown>;
  const regions = Object.keys(directory);
  const expected = ["north-america", "south-america-west"];
  if (
    regions.length !== expected.length ||
    [...regions].sort().join(",") !== expected.join(",")
  ) {
    fail(
      "invalid_configuration",
      500,
      "El directorio debe declarar exactamente ambas regiones.",
    );
  }
  return Object.fromEntries(
    expected.map((dataRegion) => {
      const project = directory[dataRegion];
      if (!project || typeof project !== "object" || Array.isArray(project)) {
        fail(
          "invalid_configuration",
          500,
          `La configuración de ${dataRegion} no es válida.`,
        );
      }
      const record = project as Record<string, unknown>;
      if (
        Object.keys(record).length !== 2 ||
        !("url" in record) ||
        !("serviceRoleKey" in record)
      ) {
        fail(
          "invalid_configuration",
          500,
          `La configuración de ${dataRegion} contiene campos no permitidos.`,
        );
      }
      const serviceRoleKey = configurationSecret(
        record.serviceRoleKey,
        `${dataRegion}.serviceRoleKey`,
      );
      return [
        dataRegion,
        {
          url: safeProjectUrl(record.url, `${dataRegion}.url`),
          serviceRoleKey,
        },
      ];
    }),
  ) as RegionalProjectDirectory;
}

export function parseProvisioningBody(
  body: string,
): OrganizationProvisioningRequest {
  if (new TextEncoder().encode(body).byteLength > maximumBodyBytes) {
    fail("request_too_large", 413, "El body excede 8 KiB.");
  }
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    fail("invalid_request", 400, "El body no contiene JSON válido.");
  }
  return parseProvisioningRequest(value);
}

async function boundedResponseText(response: Response): Promise<string> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (
    Number.isFinite(declaredLength) &&
    declaredLength > maximumResponseBytes
  ) {
    fail("regional_response_invalid", 502, "Respuesta regional demasiado grande.");
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximumResponseBytes) {
        await reader.cancel();
        fail(
          "regional_response_invalid",
          502,
          "Respuesta regional demasiado grande.",
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(combined);
}

function parseRegionalResult(
  value: unknown,
  request: OrganizationProvisioningRequest,
  expectedRegion: ProvisioningDataRegion,
): OrganizationProvisioningResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail("regional_response_invalid", 502, "Respuesta regional inválida.");
  }
  const result = value as Record<string, unknown>;
  const expectedCountry = countryConfiguration[request.countryCode];
  if (
    typeof result.organizationId !== "string" ||
    !uuidPattern.test(result.organizationId) ||
    result.countryCode !== request.countryCode ||
    result.dataRegion !== expectedRegion ||
    (result.currency !== undefined &&
      result.currency !== expectedCountry.currency) ||
    (result.timezone !== undefined &&
      result.timezone !== expectedCountry.timezone) ||
    typeof result.duplicate !== "boolean" ||
    typeof result.provisionedAt !== "string" ||
    Number.isNaN(new Date(result.provisionedAt).getTime())
  ) {
    fail(
      "regional_response_invalid",
      502,
      "La respuesta regional contradice el routing.",
    );
  }
  return {
    organizationId: result.organizationId,
    countryCode: request.countryCode,
    dataRegion: expectedRegion,
    duplicate: result.duplicate,
    ...(typeof result.currency === "string"
      ? { currency: result.currency }
      : {}),
    ...(typeof result.timezone === "string"
      ? { timezone: result.timezone }
      : {}),
    provisionedAt: new Date(result.provisionedAt).toISOString(),
  };
}

export async function routeOrganizationProvisioning(
  request: OrganizationProvisioningRequest,
  directory: RegionalProjectDirectory,
  fetcher: FetchLike = fetch,
  timeoutMilliseconds = 8_000,
): Promise<OrganizationProvisioningResult> {
  const dataRegion = dataRegionForCountry(request.countryCode);
  const project = directory[dataRegion];
  let response: Response;
  try {
    response = await fetcher(
      `${project.url}/rest/v1/rpc/provision_organization`,
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMilliseconds),
        headers: {
          apikey: project.serviceRoleKey,
          authorization: `Bearer ${project.serviceRoleKey}`,
          "content-type": "application/json",
          "x-client-info": "cobraclaro-regional-provisioning-v1",
        },
        body: JSON.stringify({
          requested_idempotency_key: request.idempotencyKey,
          requested_name: request.name,
          requested_country_code: request.countryCode,
          requested_tax_id: request.taxId,
          requested_owner_user_id: request.ownerUserId,
          requested_owner_full_name: request.ownerFullName,
        }),
      },
    );
  } catch {
    fail(
      "regional_project_unavailable",
      502,
      "El proyecto regional no está disponible.",
    );
  }
  const body = await boundedResponseText(response);
  if (!response.ok) {
    fail(
      "regional_provisioning_rejected",
      response.status >= 400 && response.status < 500 ? 409 : 502,
      "El proyecto regional rechazó el aprovisionamiento.",
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    fail("regional_response_invalid", 502, "Respuesta regional inválida.");
  }
  return parseRegionalResult(parsed, request, dataRegion);
}
