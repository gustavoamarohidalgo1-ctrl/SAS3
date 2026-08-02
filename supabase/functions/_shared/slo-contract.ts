const allowedKeys = new Set([
  "source",
  "countryCode",
  "deploymentRegion",
  "resource",
  "authenticationType",
  "windowStart",
  "windowEnd",
  "requestCount",
  "successCount",
  "rejectedCount",
  "serverErrorCount",
  "timeoutCount",
  "p50Ms",
  "p95Ms",
  "p99Ms",
  "evidenceUrl",
]);
const resources = new Set([
  "portfolio",
  "client-risks",
  "invoices",
  "clients",
]);
const countries = new Set(["PE", "CO", "EC", "CL", "MX"]);

function inputError(message: string): never {
  throw new TypeError(message);
}

function finiteNumber(value: unknown, name: string) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    inputError(`${name} debe ser numérico.`);
  }
  return value;
}

function integer(value: unknown, name: string) {
  const parsed = finiteNumber(value, name);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    inputError(`${name} debe ser un entero no negativo.`);
  }
  return parsed;
}

function text(value: unknown, name: string) {
  if (typeof value !== "string" || value.length === 0) {
    inputError(`${name} es obligatorio.`);
  }
  return value;
}

export function parseSloMeasurement(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    inputError("El cuerpo debe ser un objeto.");
  }
  const body = value as Record<string, unknown>;
  for (const key of Object.keys(body)) {
    if (!allowedKeys.has(key)) inputError(`El campo ${key} no está permitido.`);
  }
  const source = text(body.source, "source");
  const countryCode = text(body.countryCode, "countryCode");
  const deploymentRegion = text(body.deploymentRegion, "deploymentRegion");
  const resource = text(body.resource, "resource");
  const authenticationType = text(
    body.authenticationType,
    "authenticationType",
  );
  const windowStart = text(body.windowStart, "windowStart");
  const windowEnd = text(body.windowEnd, "windowEnd");
  const evidenceUrl = text(body.evidenceUrl, "evidenceUrl");
  const requestCount = integer(body.requestCount, "requestCount");
  const successCount = integer(body.successCount, "successCount");
  const rejectedCount = integer(body.rejectedCount, "rejectedCount");
  const serverErrorCount = integer(
    body.serverErrorCount,
    "serverErrorCount",
  );
  const timeoutCount = integer(body.timeoutCount, "timeoutCount");
  const p50Ms = finiteNumber(body.p50Ms, "p50Ms");
  const p95Ms = finiteNumber(body.p95Ms, "p95Ms");
  const p99Ms = finiteNumber(body.p99Ms, "p99Ms");
  const startedAt = Date.parse(windowStart);
  const endedAt = Date.parse(windowEnd);

  if (!/^[a-z0-9][a-z0-9._-]{2,63}$/u.test(source)) {
    inputError("source no es válido.");
  }
  if (!countries.has(countryCode)) inputError("countryCode no es válido.");
  if (!/^[a-z0-9][a-z0-9._-]{2,63}$/u.test(deploymentRegion)) {
    inputError("deploymentRegion no es válido.");
  }
  if (!resources.has(resource)) inputError("resource no es válido.");
  if (!["jwt", "api_key"].includes(authenticationType)) {
    inputError("authenticationType no es válido.");
  }
  if (
    !Number.isFinite(startedAt) ||
    !Number.isFinite(endedAt) ||
    endedAt <= startedAt ||
    endedAt - startedAt > 3_600_000
  ) {
    inputError("La ventana temporal no es válida.");
  }
  if (
    requestCount <= 0 ||
    successCount +
        rejectedCount +
        serverErrorCount +
        timeoutCount !==
      requestCount
  ) {
    inputError("Los conteos no coinciden con requestCount.");
  }
  if (p50Ms < 0 || p95Ms < p50Ms || p99Ms < p95Ms || p99Ms > 60_000) {
    inputError("Los percentiles no son válidos.");
  }
  if (
    evidenceUrl.length > 1000 ||
    (!evidenceUrl.startsWith("https://") &&
      !evidenceUrl.startsWith("ci://"))
  ) {
    inputError("evidenceUrl no es válido.");
  }

  return {
    measurement_source: source,
    measurement_country_code: countryCode,
    measurement_deployment_region: deploymentRegion,
    requested_resource: resource,
    requested_authentication_type: authenticationType,
    requested_window_start: new Date(startedAt).toISOString(),
    requested_window_end: new Date(endedAt).toISOString(),
    requested_request_count: requestCount,
    requested_success_count: successCount,
    requested_rejected_count: rejectedCount,
    requested_server_error_count: serverErrorCount,
    requested_timeout_count: timeoutCount,
    requested_p50_ms: p50Ms,
    requested_p95_ms: p95Ms,
    requested_p99_ms: p99Ms,
    requested_evidence_url: evidenceUrl,
  };
}
