import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

type ReleaseFile = {
  path: string;
  bytes: number;
  sha256: string;
  cachePolicy: "immutable" | "revalidate";
};

type ReleaseManifest = {
  schemaVersion: number;
  releaseId: string;
  files: ReleaseFile[];
};

function fail(message: string): never {
  throw new Error(`Release artifact gate: ${message}`);
}

function filesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

function digest(path: string) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

export function verifyReleaseArtifact(
  dist: string,
  expectedRelease?: string,
) {
  const manifestPath = join(dist, "release-manifest.json");
  const declaredManifestDigest = readFileSync(
    join(dist, "release-manifest.sha256"),
    "utf8",
  ).match(/^([0-9a-f]{64}) {2}release-manifest\.json\n?$/u)?.[1];
  if (!declaredManifestDigest) fail("sidecar SHA-256 no válido");
  if (digest(manifestPath) !== declaredManifestDigest) {
    fail("SHA-256 del manifiesto incorrecto");
  }
  const release = JSON.parse(readFileSync(manifestPath, "utf8")) as ReleaseManifest;
  if (release.schemaVersion !== 1) fail("schemaVersion no soportado");
  if (!/^[a-z0-9][a-z0-9._-]{2,79}$/iu.test(release.releaseId)) {
    fail("releaseId no es válido");
  }
  if (expectedRelease && release.releaseId !== expectedRelease) {
    fail(`se esperaba ${expectedRelease} y se obtuvo ${release.releaseId}`);
  }

  const actualPaths = filesUnder(dist)
    .map((path) => relative(dist, path).split(sep).join("/"))
    .filter(
      (path) =>
        !["release-manifest.json", "release-manifest.sha256"].includes(path),
    )
    .sort();
  const declaredPaths = release.files.map((file) => file.path).sort();
  if (new Set(declaredPaths).size !== declaredPaths.length) {
    fail("el manifiesto contiene rutas duplicadas");
  }
  if (JSON.stringify(actualPaths) !== JSON.stringify(declaredPaths)) {
    fail("el inventario declarado no coincide exactamente con dist");
  }

  for (const file of release.files) {
    if (
      file.path.startsWith("/") ||
      file.path.includes("..") ||
      file.path.includes("\\")
    ) {
      fail(`ruta insegura: ${file.path}`);
    }
    const path = join(dist, file.path);
    if (statSync(path).size !== file.bytes) {
      fail(`tamaño incorrecto: ${file.path}`);
    }
    if (digest(path) !== file.sha256) {
      fail(`SHA-256 incorrecto: ${file.path}`);
    }
    const expectedPolicy = file.path.startsWith("assets/")
      ? "immutable"
      : "revalidate";
    if (file.cachePolicy !== expectedPolicy) {
      fail(`política de caché incorrecta: ${file.path}`);
    }
  }

  for (const required of [
    "index.html",
    "sw.js",
    "sw-cache-policy.js",
    "manifest.webmanifest",
    ".vite/manifest.json",
    "cobraclaro.cdx.json",
    "THIRD_PARTY_NOTICES.txt",
    "developers/index.html",
    "developers/openapi.json",
    "developers/command-openapi.json",
    "sdk/cobraclaro-client.js",
    "sdk/cobraclaro-client.js.map",
    "sdk/cobraclaro-conformance.js",
    "sdk/cobraclaro-conformance.js.map",
    "sdk/client.d.ts",
    "sdk/conformance.d.ts",
    "sdk/encrypted-offline-store.d.ts",
    "sdk/index.d.ts",
    "sdk/mobile-session.d.ts",
    "sdk/offline-queue.d.ts",
    "sdk/package.json",
    "sdk/README.md",
    "deployment-topology.json",
    "infrastructure-contract.json",
    "provider-credential-contract.json",
    "dr-recovery-contract.json",
    "schema-snapshot.sql",
  ]) {
    if (!declaredPaths.includes(required)) fail(`falta ${required}`);
  }
  const viteManifest = JSON.parse(
    readFileSync(join(dist, ".vite/manifest.json"), "utf8"),
  ) as Record<string, { file: string; isDynamicEntry?: boolean }>;
  const dynamicEntries = Object.values(viteManifest).filter(
    (entry) => entry.isDynamicEntry,
  );
  if (dynamicEntries.length < 12) {
    fail(
      `se esperaban al menos 12 chunks dinámicos y existen ${dynamicEntries.length}`,
    );
  }
  for (const entry of dynamicEntries) {
    if (!declaredPaths.includes(entry.file)) {
      fail(`el chunk dinámico ${entry.file} no está declarado`);
    }
  }
  return {
    releaseId: release.releaseId,
    artifacts: release.files.length,
    dynamicEntries: dynamicEntries.length,
    manifestSha256: declaredManifestDigest,
  };
}

const invokedPath = process.argv[1]
  ? pathToFileURL(process.argv[1]).href
  : undefined;
if (import.meta.url === invokedPath) {
  console.log(
    JSON.stringify(
      {
        status: "passed",
        ...verifyReleaseArtifact(
          join(process.cwd(), "dist"),
          process.env.EXPECTED_RELEASE_ID,
        ),
      },
      null,
      2,
    ),
  );
}
