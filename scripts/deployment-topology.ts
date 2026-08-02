import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

export type ModuleCatalog = {
  schemaVersion: number;
  domains: Array<{
    name: string;
    accountableTeam: string;
    consistency: "strong" | "eventual";
    releaseStrategy: "atomic-monolith" | "mixed" | "independent-edge";
    deploymentUnits: string[];
    ownedEvents: string[];
  }>;
};

export type SourceFile = {
  path: string;
  bytes: number;
  sha256: string;
};

export type DeploymentUnit = {
  id: string;
  kind: "web" | "database" | "edge" | "mobile";
  deployableIndependently: boolean;
  sourceDigest: string;
  sources: SourceFile[];
};

export type DeploymentTopology = {
  schemaVersion: number;
  releaseId: string;
  domains: ModuleCatalog["domains"];
  units: DeploymentUnit[];
};

const root = process.cwd();

function filesUnder(path: string): string[] {
  const status = statSync(path);
  if (status.isFile()) return [path];
  return readdirSync(path)
    .filter((name) =>
      ![".build", ".gradle", ".swiftpm", "build"].includes(name)
    )
    .flatMap((name) => filesUnder(join(path, name)));
}

function digest(content: string | Buffer) {
  return createHash("sha256").update(content).digest("hex");
}

function inventory(paths: string[]): SourceFile[] {
  return [
    ...new Set(
      paths.flatMap((path) => filesUnder(join(root, path))),
    ),
  ]
    .filter((path) => !path.includes(`${sep}node_modules${sep}`))
    .map((path) => ({
      path: relative(root, path).split(sep).join("/"),
      bytes: statSync(path).size,
      sha256: digest(readFileSync(path)),
    }))
    .sort((left, right) => left.path.localeCompare(right.path));
}

function unit(
  id: string,
  kind: DeploymentUnit["kind"],
  deployableIndependently: boolean,
  paths: string[],
): DeploymentUnit {
  const sources = inventory(paths);
  return {
    id,
    kind,
    deployableIndependently,
    sourceDigest: digest(JSON.stringify(sources)),
    sources,
  };
}

export function readModuleCatalog(): ModuleCatalog {
  return JSON.parse(
    readFileSync(join(root, "config/module-catalog.json"), "utf8"),
  ) as ModuleCatalog;
}

export function buildDeploymentTopology(
  releaseId: string,
): DeploymentTopology {
  const catalog = readModuleCatalog();
  const edgeFunctions = readdirSync(join(root, "supabase/functions"), {
    withFileTypes: true,
  })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        entry.name !== "_shared" &&
        existsSync(join(root, "supabase/functions", entry.name, "index.ts")),
    )
    .map((entry) => entry.name)
    .sort();
  const units: DeploymentUnit[] = [
    unit("web", "web", false, [
      "src",
      "shared",
      "sdk",
      "package.json",
      "package-lock.json",
      "vite.config.ts",
      "tsconfig.json",
      "tsconfig.app.json",
    ]),
    unit("database", "database", false, [
      "supabase/migrations",
      "supabase/schema.sql",
    ]),
    unit("mobile:apple-security", "mobile", true, ["mobile/apple"]),
    unit("mobile:android-security", "mobile", true, ["mobile/android"]),
    ...edgeFunctions.map((name) =>
      unit(`edge:${name}`, "edge", true, [
        `supabase/functions/${name}`,
        "supabase/functions/_shared",
        "shared",
      ]),
    ),
  ];
  return {
    schemaVersion: 1,
    releaseId,
    domains: catalog.domains,
    units,
  };
}
