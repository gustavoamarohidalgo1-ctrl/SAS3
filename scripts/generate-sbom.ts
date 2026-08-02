import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type CycloneDxBom = {
  serialNumber?: string;
  metadata?: {
    timestamp?: string;
    component?: {
      "bom-ref"?: string;
      name?: string;
      version?: string;
      properties?: Array<{ name: string; value: string }>;
    };
  };
  components?: Array<{
    "bom-ref"?: string;
    type?: string;
    name?: string;
    version?: string;
    scope?: string;
    purl?: string;
    licenses?: Array<{ license: { id: string } }>;
    hashes?: Array<{ alg: string; content: string }>;
  }>;
  dependencies?: Array<{ ref: string; dependsOn?: string[] }>;
};

type PackageLock = {
  packages?: Record<
    string,
    {
      version?: string;
      license?: string;
      integrity?: string;
      dependencies?: Record<string, string>;
    }
  >;
};

function npmPurl(name: string, version: string) {
  const packageName = name.startsWith("@")
    ? `%40${name.slice(1)}`
    : name;
  return `pkg:npm/${packageName}@${version}`;
}

function sha512Hash(integrity?: string) {
  if (!integrity?.startsWith("sha512-")) return undefined;
  return Buffer.from(integrity.slice("sha512-".length), "base64").toString(
    "hex",
  );
}

function ensureDirectRuntimeDependencies(bom: CycloneDxBom, root: string) {
  const packageJson = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  ) as { dependencies?: Record<string, string> };
  const lock = JSON.parse(
    readFileSync(join(root, "package-lock.json"), "utf8"),
  ) as PackageLock;
  const components = (bom.components ??= []);
  const dependencyNodes = (bom.dependencies ??= []);
  const rootRef =
    bom.metadata?.component?.["bom-ref"] ?? "cobraclaro@0.1.0";
  let rootNode = dependencyNodes.find((node) => node.ref === rootRef);
  if (!rootNode) {
    rootNode = { ref: rootRef, dependsOn: [] };
    dependencyNodes.push(rootNode);
  }
  const rootTargets = new Set(rootNode.dependsOn ?? []);
  for (const name of Object.keys(packageJson.dependencies ?? {}).sort()) {
    const locked = lock.packages?.[`node_modules/${name}`];
    if (!locked?.version) {
      throw new Error(`package-lock no resolvió la dependencia runtime ${name}.`);
    }
    const reference = `${name}@${locked.version}`;
    if (!components.some((component) => component["bom-ref"] === reference)) {
      const hash = sha512Hash(locked.integrity);
      components.push({
        "bom-ref": reference,
        type: "library",
        name,
        version: locked.version,
        scope: "required",
        purl: npmPurl(name, locked.version),
        licenses: locked.license
          ? [{ license: { id: locked.license } }]
          : undefined,
        hashes: hash ? [{ alg: "SHA-512", content: hash }] : undefined,
      });
    }
    rootTargets.add(reference);
    if (!dependencyNodes.some((node) => node.ref === reference)) {
      dependencyNodes.push({ ref: reference, dependsOn: [] });
    }
  }
  rootNode.dependsOn = [...rootTargets].sort();
  components.sort((left, right) =>
    String(left["bom-ref"]).localeCompare(String(right["bom-ref"])),
  );
  for (const node of dependencyNodes) node.dependsOn?.sort();
  dependencyNodes.sort((left, right) => left.ref.localeCompare(right.ref));
}

function deterministicUuid(seed: string) {
  const hex = createHash("sha256").update(seed).digest("hex").slice(0, 32);
  const chars = [...hex];
  chars[12] = "5";
  chars[16] = ["8", "9", "a", "b"][parseInt(chars[16], 16) % 4];
  return [
    chars.slice(0, 8).join(""),
    chars.slice(8, 12).join(""),
    chars.slice(12, 16).join(""),
    chars.slice(16, 20).join(""),
    chars.slice(20).join(""),
  ].join("-");
}

export function generateSbom(
  root: string,
  dist: string,
  releaseId: string,
) {
  const raw = execFileSync(
    "npm",
    [
      "sbom",
      "--sbom-format",
      "cyclonedx",
      "--sbom-type",
      "application",
      "--omit",
      "dev",
      "--package-lock-only",
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  const bom = JSON.parse(raw) as CycloneDxBom;
  ensureDirectRuntimeDependencies(bom, root);
  const lockDigest = createHash("sha256")
    .update(readFileSync(join(root, "package-lock.json")))
    .digest("hex");
  bom.serialNumber = `urn:uuid:${deterministicUuid(
    `${releaseId}:${lockDigest}`,
  )}`;
  if (!bom.metadata?.component) {
    throw new TypeError("npm no produjo metadata.component.");
  }
  delete bom.metadata.timestamp;
  bom.metadata.component.name = "cobraclaro";
  bom.metadata.component.properties = [
    ...(bom.metadata.component.properties ?? []).filter(
      (property) => property.name !== "cobraclaro:release-id",
    ),
    { name: "cobraclaro:release-id", value: releaseId },
  ];
  const path = join(dist, "cobraclaro.cdx.json");
  writeFileSync(path, `${JSON.stringify(bom, null, 2)}\n`);
  return { path, serialNumber: bom.serialNumber };
}

const result = generateSbom(
  process.cwd(),
  join(process.cwd(), "dist"),
  process.env.VITE_RELEASE_ID ?? "development",
);
console.log(
  JSON.stringify({
    status: "generated",
    path: "dist/cobraclaro.cdx.json",
    serialNumber: result.serialNumber,
  }),
);
