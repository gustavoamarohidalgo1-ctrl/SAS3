const capabilityKeys = new Set(["capability", "releaseId"]);
const webVitalKeys = new Set([
  "type", "releaseId", "name", "value", "rating", "navigationType",
  "capability",
]);
const operationErrorKeys = new Set([
  "type", "releaseId", "capability", "code", "operationId", "retriable",
]);
const activationKeys = new Set([
  "type", "releaseId", "capability", "event", "operationId",
]);
export const activationEvents = new Set([
  "csv_import.completed",
  "payment.registered",
  "promise.registered",
  "client.created",
]);
export const webVitalNames = new Set(["CLS", "INP", "LCP"]);
const operationIdPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu;
export const capabilities = new Set([
  "dashboard",
  "portfolio",
  "clients",
  "commercial",
  "messages",
  "operations",
  "portal",
  "automation",
  "analytics",
  "vision",
  "settings",
]);

function inputError(message: string): never {
  throw new TypeError(message);
}

function parseCapabilityError(body: Record<string, unknown>) {
  for (const key of Object.keys(body)) {
    if (!capabilityKeys.has(key)) inputError(`El campo ${key} no está permitido.`);
  }
  validateCapability(body.capability);
  validateReleaseId(body.releaseId);
  return {
    capability: body.capability,
    releaseId: body.releaseId,
  };
}

function parseActivation(body: Record<string, unknown>) {
  for (const key of Object.keys(body)) {
    if (!activationKeys.has(key)) {
      inputError(`El campo ${key} no está permitido.`);
    }
  }
  validateReleaseId(body.releaseId);
  validateCapability(body.capability);
  if (typeof body.event !== "string" || !activationEvents.has(body.event)) {
    inputError("event no es válido.");
  }
  if (
    typeof body.operationId !== "string" ||
    !operationIdPattern.test(body.operationId)
  ) {
    inputError("operationId no es válido.");
  }
  return {
    type: "activation" as const,
    releaseId: body.releaseId,
    capability: body.capability,
    event: body.event,
    operationId: body.operationId,
  };
}

export function parseClientTelemetry(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    inputError("El cuerpo debe ser un objeto.");
  }
  const body = value as Record<string, unknown>;
  if (body.type === "operation-error") {
    for (const key of Object.keys(body)) {
      if (!operationErrorKeys.has(key)) {
        inputError(`El campo ${key} no está permitido.`);
      }
    }
    validateReleaseId(body.releaseId);
    validateCapability(body.capability);
    if (
      typeof body.code !== "string" ||
      !/^[A-Z][A-Z0-9_]{2,63}$/u.test(body.code)
    ) {
      inputError("code no es válido.");
    }
    if (
      typeof body.operationId !== "string" ||
      !operationIdPattern.test(body.operationId)
    ) {
      inputError("operationId no es válido.");
    }
    if (typeof body.retriable !== "boolean") {
      inputError("retriable no es válido.");
    }
    return {
      type: "operation-error" as const,
      releaseId: body.releaseId,
      capability: body.capability,
      code: body.code,
      operationId: body.operationId,
      retriable: body.retriable,
    };
  }
  if (body.type === "activation") {
    return parseActivation(body);
  }
  if (body.type === "web-vital") {
    for (const key of Object.keys(body)) {
      if (!webVitalKeys.has(key)) inputError(`El campo ${key} no está permitido.`);
    }
    if (!webVitalNames.has(String(body.name))) {
      inputError("name no es válido.");
    }
    if (
      typeof body.value !== "number" || !Number.isFinite(body.value) ||
      body.value < 0 || body.value > 120_000
    ) {
      inputError("value no es válido.");
    }
    if (!["good", "needs-improvement", "poor"].includes(String(body.rating))) {
      inputError("rating no es válido.");
    }
    if (
      typeof body.navigationType !== "string" ||
      body.navigationType.length > 40
    ) {
      inputError("navigationType no es válido.");
    }
    validateReleaseId(body.releaseId);
    validateCapability(body.capability);
    return {
      type: "web-vital" as const,
      releaseId: body.releaseId,
      name: body.name,
      value: body.value,
      rating: body.rating,
      navigationType: body.navigationType,
      capability: body.capability,
    };
  }
  return parseCapabilityError(body);
}

function validateCapability(value: unknown): asserts value is string {
  if (typeof value !== "string" || !capabilities.has(value)) {
    inputError("capability no es válida.");
  }
}

function validateReleaseId(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^[a-z0-9][a-z0-9._-]{2,79}$/iu.test(value)
  ) {
    inputError("releaseId no es válido.");
  }
}
