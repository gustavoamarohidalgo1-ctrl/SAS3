import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type Component = {
  name: string;
  version: string;
  purl: string;
  licenses?: Array<{ license?: { id?: string } }>;
};

const root = process.cwd();
const dist = join(root, "dist");
const bom = JSON.parse(
  readFileSync(join(dist, "cobraclaro.cdx.json"), "utf8"),
) as { components?: Component[] };

const sections = [...(bom.components ?? [])]
  .sort((left, right) => left.purl.localeCompare(right.purl))
  .map((component) => {
    const packageDirectory = join(root, "node_modules", component.name);
    const licenseFile = readdirSync(packageDirectory).find((name) =>
      /^licen[cs]e(?:\..*)?$/iu.test(name),
    );
    if (!licenseFile) {
      throw new Error(`No se encontró licencia para ${component.name}.`);
    }
    const licenses = (component.licenses ?? [])
      .map((entry) => entry.license?.id)
      .filter((license): license is string => Boolean(license))
      .join(" OR ");
    if (!licenses) {
      throw new Error(`El SBOM no identifica licencia para ${component.name}.`);
    }
    const separator = "=".repeat(80);
    return [
      separator,
      `${component.name}@${component.version}`,
      `SPDX: ${licenses}`,
      `PURL: ${component.purl}`,
      separator,
      readFileSync(join(packageDirectory, licenseFile), "utf8").trim(),
    ].join("\n");
  });

writeFileSync(
  join(dist, "THIRD_PARTY_NOTICES.txt"),
  [
    "CobraClaro — Third-Party Notices",
    "Generated from the attested production SBOM.",
    "",
    ...sections,
    "",
  ].join("\n"),
);
console.log(
  JSON.stringify({
    status: "generated",
    components: sections.length,
    path: "dist/THIRD_PARTY_NOTICES.txt",
  }),
);
