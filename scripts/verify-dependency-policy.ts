import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

type Policy = {
  schemaVersion: number;
  allowedRuntimeLicenses: string[];
  requiredHashAlgorithm: string;
  maximumRuntimeComponents: number;
};

type Component = {
  name?: string;
  version?: string;
  purl?: string;
  hashes?: Array<{ alg?: string; content?: string }>;
  licenses?: Array<{ license?: { id?: string }; expression?: string }>;
};

export function verifyDependencyPolicy(
  components: Component[],
  notices: string,
  policy: Policy,
) {
  if (
    policy.schemaVersion !== 1 ||
    policy.maximumRuntimeComponents < 1 ||
    policy.allowedRuntimeLicenses.length < 1
  ) {
    throw new Error("Dependency policy gate: configuración inválida");
  }
  if (components.length > policy.maximumRuntimeComponents) {
    throw new Error(
      `Dependency policy gate: ${components.length} componentes exceden ` +
        `${policy.maximumRuntimeComponents}`,
    );
  }
  const allowed = new Set(policy.allowedRuntimeLicenses);
  for (const component of components) {
    if (!component.name || !component.version || !component.purl) {
      throw new Error("Dependency policy gate: componente sin identidad");
    }
    const licenses = (component.licenses ?? []).map((entry) => {
      if (entry.expression || !entry.license?.id) {
        throw new Error(
          `Dependency policy gate: licencia ambigua en ${component.name}`,
        );
      }
      return entry.license.id;
    });
    if (licenses.length === 0) {
      throw new Error(
        `Dependency policy gate: ${component.name} no declara licencia`,
      );
    }
    for (const license of licenses) {
      if (!allowed.has(license)) {
        throw new Error(
          `Dependency policy gate: ${component.name} usa ${license}`,
        );
      }
    }
    const requiredHash = (component.hashes ?? []).find(
      (hash) => hash.alg === policy.requiredHashAlgorithm,
    );
    if (
      !requiredHash?.content?.match(/^[0-9a-f]{128}$/u) &&
      policy.requiredHashAlgorithm === "SHA-512"
    ) {
      throw new Error(
        `Dependency policy gate: hash ausente para ${component.name}`,
      );
    }
    for (const marker of [
      `${component.name}@${component.version}`,
      `PURL: ${component.purl}`,
      `SPDX: ${licenses.join(" OR ")}`,
    ]) {
      if (!notices.includes(marker)) {
        throw new Error(
          `Dependency policy gate: aviso incompleto para ${component.name}`,
        );
      }
    }
  }
  if (/\/Users\/|\/home\/runner\/|authorization|token=|password=/iu.test(notices)) {
    throw new Error("Dependency policy gate: avisos contienen material sensible");
  }
  return {
    components: components.length,
    licenses: [...new Set(
      components.flatMap((component) =>
        (component.licenses ?? [])
          .map((entry) => entry.license?.id)
          .filter((license): license is string => Boolean(license)),
      ),
    )].sort(),
  };
}

const invokedPath = process.argv[1]
  ? pathToFileURL(process.argv[1]).href
  : undefined;
if (import.meta.url === invokedPath) {
  const root = process.cwd();
  const bom = JSON.parse(
    readFileSync(join(root, "dist/cobraclaro.cdx.json"), "utf8"),
  ) as { components?: Component[] };
  const policy = JSON.parse(
    readFileSync(join(root, "config/dependency-policy.json"), "utf8"),
  ) as Policy;
  const result = verifyDependencyPolicy(
    bom.components ?? [],
    readFileSync(join(root, "dist/THIRD_PARTY_NOTICES.txt"), "utf8"),
    policy,
  );
  console.log(JSON.stringify({ status: "passed", ...result }));
}
