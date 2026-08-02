import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const source = [
  "index.ts",
  "client.ts",
  "offline-queue.ts",
  "encrypted-offline-store.ts",
  "mobile-session.ts",
  "conformance.ts",
]
  .map((name) => readFileSync(join(root, "sdk", name), "utf8"))
  .join("\n");
const javascriptPath = join(root, "dist/sdk/cobraclaro-client.js");
const conformanceJavascriptPath = join(
  root,
  "dist/sdk/cobraclaro-conformance.js",
);
const declarationPath = join(root, "dist/sdk/index.d.ts");
const clientDeclarationPath = join(root, "dist/sdk/client.d.ts");
const offlineDeclarationPath = join(root, "dist/sdk/offline-queue.d.ts");
const encryptedOfflineDeclarationPath = join(
  root,
  "dist/sdk/encrypted-offline-store.d.ts",
);
const mobileSessionDeclarationPath = join(
  root,
  "dist/sdk/mobile-session.d.ts",
);
const conformanceDeclarationPath = join(root, "dist/sdk/conformance.d.ts");
const sourceMapPath = join(root, "dist/sdk/cobraclaro-client.js.map");
const conformanceSourceMapPath = join(
  root,
  "dist/sdk/cobraclaro-conformance.js.map",
);
const packagePath = join(root, "dist/sdk/package.json");
const readmePath = join(root, "dist/sdk/README.md");
const failures: string[] = [];
const expectedFiles = [
  "README.md",
  "client.d.ts",
  "cobraclaro-client.js",
  "cobraclaro-client.js.map",
  "cobraclaro-conformance.js",
  "cobraclaro-conformance.js.map",
  "conformance.d.ts",
  "encrypted-offline-store.d.ts",
  "index.d.ts",
  "mobile-session.d.ts",
  "offline-queue.d.ts",
  "package.json",
];
try {
  const actualFiles = readdirSync(join(root, "dist/sdk")).sort();
  if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) {
    failures.push("el inventario del SDK contiene archivos extra o faltantes");
  }
} catch {
  failures.push("dist/sdk no existe");
}

for (const forbidden of [
  /from ["']react/iu,
  /supabase/iu,
  /localStorage|sessionStorage/iu,
  /crypto\.randomUUID/iu,
  /organizationId|organization_id/iu,
]) {
  if (forbidden.test(source)) failures.push(`dependencia prohibida: ${forbidden}`);
}
for (const required of [
  "getAccessToken",
  "idempotencyKey",
  "CobraClaroApiError",
  "CobraClaroNetworkError",
  "command-api-v1",
  "read-api-v1",
  "OfflineCommandQueue",
  "OfflineCommandStore",
  "partitionKey",
  "awaiting_mfa",
  "insertIfAbsent",
  "runExclusiveFlush",
  "concurrent_flush",
  "verifyOfflineCommandStoreConformance",
  "atomic_insert_if_absent",
  "cross_process_exclusive_flush",
  "MobileSessionController",
  "MobileSessionRequiredError",
  "deploymentDataRegion",
  "abortActiveRequests",
  "EncryptedOfflineCommandStore",
  "OfflineCommandCipher",
  "AtomicEncryptedRecordStore",
  "recovered_command_invalid",
  "authenticatedContext",
]) {
  if (!source.includes(required)) failures.push(`falta ${required}`);
}
for (const path of [
  javascriptPath,
  conformanceJavascriptPath,
  declarationPath,
  clientDeclarationPath,
  offlineDeclarationPath,
  encryptedOfflineDeclarationPath,
  mobileSessionDeclarationPath,
  conformanceDeclarationPath,
  sourceMapPath,
  conformanceSourceMapPath,
  packagePath,
  readmePath,
]) {
  try {
    if (statSync(path).size === 0) failures.push(`${path} está vacío`);
  } catch {
    failures.push(`${path} no existe`);
  }
}
if (failures.length === 0 && statSync(javascriptPath).size > 30_720) {
  failures.push("el SDK supera el presupuesto de 30 KiB");
}
if (
  failures.length === 0 &&
  statSync(conformanceJavascriptPath).size > 30_720
) {
  failures.push("el kit de conformidad supera el presupuesto de 30 KiB");
}

if (failures.length === 0) {
  const packageManifest = JSON.parse(
    readFileSync(packagePath, "utf8"),
  ) as {
    dependencies?: Record<string, string>;
    exports?: Record<string, unknown>;
  };
  if (
    Object.keys(packageManifest.dependencies ?? {}).length > 0 ||
    !packageManifest.exports?.["."] ||
    !packageManifest.exports?.["./conformance"]
  ) {
    failures.push("la metadata del SDK introduce dependencias o no exporta '.'");
  }
  const sdk = await import(pathToFileURL(javascriptPath).href);
  for (const exported of [
    "CobraClaroClient",
    "CobraClaroApiError",
    "CobraClaroNetworkError",
    "CobraClaroProtocolError",
    "OfflineCommandQueue",
    "MemoryOfflineCommandStore",
    "MobileSessionController",
    "MobileSessionRequiredError",
    "EncryptedOfflineCommandStore",
    "EncryptedOfflineStoreError",
    "MemoryEncryptedRecordStore",
  ]) {
    if (typeof sdk[exported] !== "function") {
      failures.push(`el bundle no exporta ${exported}`);
    }
  }
  const conformance = await import(
    pathToFileURL(conformanceJavascriptPath).href
  );
  if (
    typeof conformance.verifyOfflineCommandStoreConformance !== "function"
  ) {
    failures.push("el bundle no exporta verifyOfflineCommandStoreConformance");
  }
}

console.log(
  JSON.stringify({
    status: failures.length === 0 ? "passed" : "failed",
    runtimeDependencies: 0,
    reactCoupling: false,
    supabaseCoupling: false,
    implicitStorage: false,
    javascriptBytes:
      failures.some((failure) => failure.includes("no existe"))
        ? null
        : statSync(javascriptPath).size,
    conformanceJavascriptBytes:
      failures.some((failure) => failure.includes("no existe"))
        ? null
        : statSync(conformanceJavascriptPath).size,
    failures,
  }),
);
if (failures.length > 0) process.exit(1);
