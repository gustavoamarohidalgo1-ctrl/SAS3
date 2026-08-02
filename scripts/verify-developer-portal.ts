import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { parseDocument } from "yaml";

type JsonRecord = Record<string, unknown>;

function fail(message: string): never {
  throw new Error(`Developer portal gate: ${message}`);
}

function record(value: unknown, name: string): JsonRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail(`${name} no es un objeto`);
  }
  return value as JsonRecord;
}

export function verifyDeveloperPortal(
  openApiPath: string,
  portalDirectory: string,
  commandOpenApiPath?: string,
) {
  const document = parseDocument(readFileSync(openApiPath, "utf8"));
  if (document.errors.length > 0) fail("OpenAPI fuente inválido");
  const source = record(document.toJS(), "OpenAPI fuente");
  const published = JSON.parse(
    readFileSync(join(portalDirectory, "openapi.json"), "utf8"),
  ) as unknown;
  if (!isDeepStrictEqual(source, published)) {
    fail("openapi.json no coincide exactamente con la fuente");
  }
  if (commandOpenApiPath) {
    const commandDocument = parseDocument(
      readFileSync(commandOpenApiPath, "utf8"),
    );
    if (commandDocument.errors.length > 0) fail("Command OpenAPI inválido");
    const commandPublished = JSON.parse(
      readFileSync(
        join(portalDirectory, "command-openapi.json"),
        "utf8",
      ),
    ) as unknown;
    if (!isDeepStrictEqual(commandDocument.toJS(), commandPublished)) {
      fail("command-openapi.json no coincide exactamente con la fuente");
    }
  }

  const html = readFileSync(join(portalDirectory, "index.html"), "utf8");
  const paths = record(source.paths, "paths");
  for (const [path, value] of Object.entries(paths)) {
    const get = record(record(value, path).get, `GET ${path}`);
    for (const expected of [path, get.operationId, get["x-required-scope"]]) {
      if (typeof expected !== "string" || !html.includes(expected)) {
        fail(`falta documentación para GET ${path}`);
      }
    }
  }
  const lifecycle = record(
    source["x-cobraclaro-lifecycle"],
    "x-cobraclaro-lifecycle",
  );
  for (const value of [
    lifecycle.contractRevision,
    lifecycle.status,
    String(lifecycle.minimumNoticeDays),
  ]) {
    if (!html.includes(String(value))) fail("lifecycle no coincide con OpenAPI");
  }
  const required = [
    "Content-Security-Policy",
    "X-API-Environment: sandbox",
    "data.sandbox: true",
    "Authorization: Bearer ${COBRACLARO_API_KEY}",
    'href="./openapi.json"',
  ];
  for (const value of required) {
    if (!html.includes(value)) fail(`falta ${value}`);
  }
  const forbidden = [
    /<script\b/iu,
    /\borganization_?id\b/iu,
    /SUPABASE_SERVICE_ROLE_KEY/u,
    /cc_live_[0-9a-f]/iu,
    /(?:src|href)=["']https?:/iu,
    /http:\/\//iu,
  ];
  for (const pattern of forbidden) {
    if (pattern.test(html)) fail(`contenido inseguro: ${pattern}`);
  }
  return {
    paths: Object.keys(paths).length,
    htmlBytes: Buffer.byteLength(html),
    openApiBytes: Buffer.byteLength(JSON.stringify(published)),
    externalScripts: 0,
  };
}

const invokedPath = process.argv[1]
  ? pathToFileURL(process.argv[1]).href
  : undefined;
if (import.meta.url === invokedPath) {
  console.log(
    JSON.stringify({
      status: "passed",
      ...verifyDeveloperPortal(
        join(process.cwd(), "docs/openapi/read-api-v1.yaml"),
        join(process.cwd(), "dist/developers"),
        join(process.cwd(), "docs/openapi/command-api-v1.yaml"),
      ),
    }),
  );
}
