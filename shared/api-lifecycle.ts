export type ApiLifecycle = {
  majorVersion: number;
  contractRevision: string;
  status: "active" | "deprecated";
  introducedAt: string;
  deprecationAt: string | null;
  sunsetAt: string | null;
  deprecationDocumentationUrl: string | null;
  minimumNoticeDays: number;
};

const UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u;

function parseLifecycleInstant(value: string, name: string) {
  if (!UTC_INSTANT.test(value)) {
    throw new TypeError(`${name} debe ser un instante UTC.`);
  }
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    throw new TypeError(`${name} debe ser un instante UTC.`);
  }
  return timestamp;
}

export function apiLifecycleHeaders(
  lifecycle: ApiLifecycle,
): Record<string, string> {
  if (
    !Number.isSafeInteger(lifecycle.majorVersion) ||
    lifecycle.majorVersion < 1 ||
    !/^\d{4}-\d{2}-\d{2}$/u.test(lifecycle.contractRevision) ||
    !Number.isSafeInteger(lifecycle.minimumNoticeDays) ||
    lifecycle.minimumNoticeDays < 365
  ) {
    throw new TypeError("La política de ciclo de vida de la API no es válida.");
  }
  parseLifecycleInstant(lifecycle.introducedAt, "introducedAt");

  const headers = {
    "X-API-Version": lifecycle.contractRevision,
    "X-API-Major-Version": String(lifecycle.majorVersion),
    "X-API-Lifecycle": lifecycle.status,
  };
  if (lifecycle.status === "active") {
    if (
      lifecycle.deprecationAt !== null ||
      lifecycle.sunsetAt !== null ||
      lifecycle.deprecationDocumentationUrl !== null
    ) {
      throw new TypeError("Una API activa no debe anunciar deprecación.");
    }
    return headers;
  }

  if (
    lifecycle.deprecationAt === null ||
    lifecycle.sunsetAt === null ||
    lifecycle.deprecationDocumentationUrl === null
  ) {
    throw new TypeError("Una API deprecada requiere fechas y documentación.");
  }
  const deprecationAt = parseLifecycleInstant(
    lifecycle.deprecationAt,
    "deprecationAt",
  );
  const sunsetAt = parseLifecycleInstant(lifecycle.sunsetAt, "sunsetAt");
  const minimumNoticeMs =
    lifecycle.minimumNoticeDays * 24 * 60 * 60 * 1000;
  if (
    deprecationAt < Date.parse(lifecycle.introducedAt) ||
    sunsetAt - deprecationAt < minimumNoticeMs
  ) {
    throw new TypeError("La API no respeta el aviso mínimo de retiro.");
  }
  let documentationUrl: URL;
  try {
    documentationUrl = new URL(lifecycle.deprecationDocumentationUrl);
  } catch {
    throw new TypeError("La documentación de deprecación debe usar HTTPS.");
  }
  if (
    documentationUrl.protocol !== "https:" ||
    documentationUrl.username ||
    documentationUrl.password ||
    documentationUrl.search ||
    documentationUrl.hash
  ) {
    throw new TypeError("La documentación de deprecación debe usar HTTPS.");
  }

  return {
    ...headers,
    Deprecation: `@${Math.floor(deprecationAt / 1000)}`,
    Sunset: new Date(sunsetAt).toUTCString(),
    Link:
      `<${documentationUrl.toString()}>; rel="deprecation"; ` +
      'type="text/html"',
  };
}
