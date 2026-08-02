import { readFileSync } from "node:fs";
import { parseDocument } from "yaml";
import {
  READ_API_LIFECYCLE,
  readApiLifecycleHeaders,
} from "../shared/read-api-contract";

const document = parseDocument(
  readFileSync("docs/openapi/read-api-v1.yaml", "utf8"),
);
if (document.errors.length > 0) {
  throw new Error(
    `OpenAPI YAML is invalid: ${document.errors
      .map((error) => error.message)
      .join("; ")}`,
  );
}
const api = document.toJS() as Record<string, unknown>;
if (api.openapi !== "3.1.0") throw new Error("OpenAPI 3.1.0 is required.");
const lifecycle = api["x-cobraclaro-lifecycle"] as Record<string, unknown>;
for (const [key, expected] of Object.entries(READ_API_LIFECYCLE)) {
  if (lifecycle?.[key] !== expected) {
    throw new Error(`OpenAPI lifecycle ${key} does not match runtime.`);
  }
}
readApiLifecycleHeaders(READ_API_LIFECYCLE);

const paths = api.paths as Record<
  string,
  { get?: { responses?: Record<string, unknown>; parameters?: unknown[] } }
>;
const requiredPaths = ["/portfolio", "/client-risks", "/invoices", "/clients"];
const requiredScopes: Record<string, string> = {
  "/portfolio": "portfolio:read",
  "/client-risks": "client-risks:read",
  "/invoices": "invoices:read",
  "/clients": "clients:read",
};
for (const path of requiredPaths) {
  if (!paths[path]?.get?.responses?.["200"]) {
    throw new Error(`${path} must declare a GET 200 response.`);
  }
  if (!paths[path]?.get?.responses?.["429"]) {
    throw new Error(`${path} must declare quota exhaustion.`);
  }
  if (
    (paths[path].get as Record<string, unknown>)["x-required-scope"] !==
    requiredScopes[path]
  ) {
    throw new Error(`${path} must declare ${requiredScopes[path]}.`);
  }
}
for (const path of ["/invoices", "/clients"]) {
  const serialized = JSON.stringify(paths[path].get?.parameters);
  if (!serialized.includes("/parameters/Cursor")) {
    throw new Error(`${path} must expose the shared opaque cursor.`);
  }
}
const serializedApi = JSON.stringify(api);
if (
  serializedApi.includes("organizationId") ||
  serializedApi.includes("organization_id")
) {
  throw new Error("The public API must never accept organization identifiers.");
}
if (!serializedApi.includes("bearerAuth")) {
  throw new Error("The public API must require bearer authentication.");
}
if (!serializedApi.includes("apiKeyAuth")) {
  throw new Error("The public API must document API key authentication.");
}
const components = api.components as {
  responses?: Record<string, { headers?: Record<string, unknown> }>;
};
const lifecycleResponseHeaders = [
  "X-API-Version",
  "X-API-Major-Version",
  "X-API-Lifecycle",
  "X-API-Environment",
  "Deprecation",
  "Sunset",
  "Link",
];
for (const [name, response] of Object.entries(components.responses ?? {})) {
  for (const header of lifecycleResponseHeaders) {
    if (!response.headers?.[header]) {
      throw new Error(`${name} must document lifecycle header ${header}.`);
    }
  }
}
if (
  !serializedApi.toLocaleLowerCase("es").includes("datos sintéticos") ||
  !serializedApi.includes('"sandbox"')
) {
  throw new Error("The public API must document its isolated sandbox.");
}

process.stdout.write(
  `${JSON.stringify({
    status: "passed",
    openapi: api.openapi,
    paths: requiredPaths.length,
    organizationParameter: false,
    authentication: ["jwt", "api_key"],
    lifecycle: READ_API_LIFECYCLE.status,
    minimumNoticeDays: READ_API_LIFECYCLE.minimumNoticeDays,
    isolatedSandbox: true,
  })}\n`,
);
