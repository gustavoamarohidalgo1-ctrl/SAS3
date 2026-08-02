import { readFileSync } from "node:fs";
import { parseDocument } from "yaml";
import {
  COMMAND_API_LIFECYCLE,
  commandApiLifecycleHeaders,
} from "../shared/command-api-contract";

const document = parseDocument(
  readFileSync("docs/openapi/command-api-v1.yaml", "utf8"),
);
if (document.errors.length > 0) {
  throw new Error(
    `Command OpenAPI YAML is invalid: ${document.errors
      .map((error) => error.message)
      .join("; ")}`,
  );
}
const api = document.toJS() as Record<string, unknown>;
if (api.openapi !== "3.1.0") throw new Error("OpenAPI 3.1.0 is required.");
const lifecycle = api["x-cobraclaro-lifecycle"] as Record<string, unknown>;
for (const [key, expected] of Object.entries(COMMAND_API_LIFECYCLE)) {
  if (lifecycle?.[key] !== expected) {
    throw new Error(`Command OpenAPI lifecycle ${key} differs from runtime.`);
  }
}
commandApiLifecycleHeaders();

type Operation = {
  post?: {
    parameters?: unknown[];
    requestBody?: unknown;
    responses?: Record<string, unknown>;
    security?: unknown[];
  };
};
const paths = api.paths as Record<string, Operation>;
const requiredPaths = [
  "/invoices",
  "/payments",
  "/payment-promises",
  "/credit-evaluations",
];
for (const path of requiredPaths) {
  const operation = paths[path]?.post;
  if (!operation?.requestBody || !operation.responses?.["201"]) {
    throw new Error(`${path} must declare POST body and 201 response.`);
  }
  for (const status of ["400", "401", "403", "404", "409", "422", "500"]) {
    if (!operation.responses[status]) {
      throw new Error(`${path} must declare response ${status}.`);
    }
  }
  if (
    !JSON.stringify(operation.parameters).includes(
      "/parameters/IdempotencyKey",
    )
  ) {
    throw new Error(`${path} must require Idempotency-Key.`);
  }
}
const serialized = JSON.stringify(api);
if (/organization(Id|_id)/iu.test(serialized)) {
  throw new Error("Command API must not accept organization identifiers.");
}
if (!serialized.includes("bearerAuth") || serialized.includes("apiKeyAuth")) {
  throw new Error("Command API must use JWT only.");
}
const security = api.security as Array<Record<string, unknown>>;
if (
  security.length !== 1 ||
  Object.keys(security[0]).join(",") !== "bearerAuth"
) {
  throw new Error("Command API security must be bearerAuth only.");
}
const components = api.components as {
  schemas?: Record<string, unknown>;
  responses?: Record<string, { headers?: Record<string, unknown> }>;
};
for (const schema of [
  "CreateInvoiceCommand",
  "RegisterPaymentCommand",
  "RegisterPromiseCommand",
  "CreditEvaluationCommand",
]) {
  if (!JSON.stringify(components.schemas?.[schema]).includes(
    '"additionalProperties":false',
  )) {
    throw new Error(`${schema} must reject unknown fields.`);
  }
}
for (const [name, response] of Object.entries(components.responses ?? {})) {
  for (const header of [
    "X-API-Version",
    "X-API-Major-Version",
    "X-API-Lifecycle",
    "Deprecation",
    "Sunset",
    "Link",
    "X-Request-Id",
  ]) {
    if (!response.headers?.[header]) {
      throw new Error(`${name} must document ${header}.`);
    }
  }
}
console.log(
  JSON.stringify({
    status: "passed",
    openapi: api.openapi,
    paths: requiredPaths.length,
    authentication: ["jwt"],
    idempotencyRequired: true,
    organizationParameter: false,
    lifecycle: COMMAND_API_LIFECYCLE.status,
  }),
);
