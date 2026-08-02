import { readFileSync } from "node:fs";
import { join } from "node:path";

type Component = {
  "bom-ref"?: string;
  name?: string;
  purl?: string;
  scope?: string;
};

type CycloneDxBom = {
  $schema?: string;
  bomFormat?: string;
  specVersion?: string;
  serialNumber?: string;
  metadata?: {
    timestamp?: string;
    component?: Component & {
      type?: string;
      properties?: Array<{ name: string; value: string }>;
    };
  };
  components?: Component[];
  dependencies?: Array<{ ref: string; dependsOn?: string[] }>;
};

function fail(message: string): never {
  throw new Error(`SBOM gate: ${message}`);
}

const path = join(process.cwd(), "dist/cobraclaro.cdx.json");
const raw = readFileSync(path, "utf8");
const bom = JSON.parse(raw) as CycloneDxBom;
if (
  bom.$schema !== "http://cyclonedx.org/schema/bom-1.5.schema.json" ||
  bom.bomFormat !== "CycloneDX" ||
  bom.specVersion !== "1.5"
) {
  fail("se requiere CycloneDX 1.5");
}
if (
  !bom.serialNumber?.match(
    /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
  )
) {
  fail("serialNumber no es determinista UUIDv5");
}
if (
  bom.metadata?.timestamp ||
  bom.metadata?.component?.type !== "application" ||
  bom.metadata?.component?.name !== "cobraclaro" ||
  bom.metadata?.component?.purl !== "pkg:npm/cobraclaro@0.1.0"
) {
  fail("metadata del componente raíz no es canónica");
}
const releaseId = bom.metadata.component.properties?.find(
  (property) => property.name === "cobraclaro:release-id",
)?.value;
if (!releaseId?.match(/^[a-z0-9][a-z0-9._-]{2,79}$/iu)) {
  fail("falta la release pública");
}

const components = bom.components ?? [];
if (components.length < 10) fail("el inventario productivo está incompleto");
const names = new Set(components.map((component) => component.name));
for (const required of [
  "@supabase/supabase-js",
  "lucide-react",
  "react",
  "react-dom",
]) {
  if (!names.has(required)) fail(`falta la dependencia runtime ${required}`);
}
for (const forbidden of [
  "@vitejs/plugin-react",
  "eslint",
  "tsx",
  "typescript",
  "vite",
  "vitest",
]) {
  if (names.has(forbidden)) fail(`la toolchain ${forbidden} entró al runtime`);
}

const references = new Set(
  [
    bom.metadata.component["bom-ref"],
    ...components.map((component) => component["bom-ref"]),
  ].filter((reference): reference is string => Boolean(reference)),
);
if (references.size !== components.length + 1) {
  fail("existen bom-ref ausentes o duplicados");
}
for (const dependency of bom.dependencies ?? []) {
  if (!references.has(dependency.ref)) {
    fail(`dependency ref desconocida: ${dependency.ref}`);
  }
  for (const target of dependency.dependsOn ?? []) {
    if (!references.has(target)) fail(`dependsOn desconocido: ${target}`);
  }
}
if (/\/Users\/|\/home\/runner\/|authorization|token=|password=/iu.test(raw)) {
  fail("el SBOM contiene rutas locales o material sensible");
}

console.log(
  JSON.stringify({
    status: "passed",
    format: `${bom.bomFormat} ${bom.specVersion}`,
    releaseId,
    components: components.length,
    dependencyNodes: bom.dependencies?.length ?? 0,
  }),
);
