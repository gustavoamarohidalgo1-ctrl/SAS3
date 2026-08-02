import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import ts from "typescript";

type BoundaryConfig = {
  allowedLayerDependencies: Record<string, string[]>;
  featureCompositionRoots: string[];
  requiredDomainModules: string[];
  allowedFeatureDependencies: Record<string, string[]>;
};

const root = process.cwd();
const sourceRoot = join(root, "src");
const config = JSON.parse(
  readFileSync(join(root, "config/architecture-boundaries.json"), "utf8"),
) as BoundaryConfig;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory()
      ? sourceFiles(path)
      : /\.(?:ts|tsx)$/.test(name)
        ? [path]
        : [];
  });
}

function importSpecifiers(path: string): string[] {
  const source = ts.createSourceFile(
    path,
    readFileSync(path, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const specifiers: string[] = [];

  function visit(node: ts.Node) {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specifiers.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  return specifiers;
}

function resolveSourceImport(source: string, specifier: string) {
  if (!specifier.startsWith(".")) return undefined;
  const unresolved = resolve(dirname(source), specifier);
  const candidates = extname(unresolved)
    ? [unresolved]
    : [
        `${unresolved}.ts`,
        `${unresolved}.tsx`,
        join(unresolved, "index.ts"),
        join(unresolved, "index.tsx"),
      ];
  return candidates.find(
    (candidate) =>
      candidate.startsWith(`${sourceRoot}${sep}`) &&
      (() => {
        try {
          return statSync(candidate).isFile();
        } catch {
          return false;
        }
      })(),
  );
}

function sourceSegments(path: string) {
  return relative(sourceRoot, path).split(sep);
}

function fail(violations: string[]): never {
  throw new Error(
    `Module boundary gate encontró ${violations.length} violación(es):\n${violations
      .map((violation) => `- ${violation}`)
      .join("\n")}`,
  );
}

const files = sourceFiles(sourceRoot);
const graph = new Map<string, string[]>();
const violations: string[] = [];
const featureEdges = new Set<string>();
const moduleEdges = new Set<string>();

for (const source of files) {
  const sourceParts = sourceSegments(source);
  const sourceLayer = sourceParts[0];
  const targets = importSpecifiers(source)
    .map((specifier) => resolveSourceImport(source, specifier))
    .filter((target): target is string => Boolean(target));
  graph.set(source, targets);

  for (const target of targets) {
    const targetParts = sourceSegments(target);
    const targetLayer = targetParts[0];
    if (
      targetLayer !== sourceLayer &&
      config.allowedLayerDependencies[sourceLayer] &&
      config.allowedLayerDependencies[targetLayer] &&
      !config.allowedLayerDependencies[sourceLayer].includes(targetLayer)
    ) {
      violations.push(
        `${relative(root, source)} (${sourceLayer}) no puede depender de ` +
          `${relative(root, target)} (${targetLayer})`,
      );
    }

    if (sourceLayer === "features" && targetLayer === "features") {
      const sourceFeature = sourceParts[1];
      const targetFeature = targetParts[1];
      if (sourceFeature !== targetFeature) {
        featureEdges.add(`${sourceFeature} -> ${targetFeature}`);
        const isCompositionRoot =
          config.featureCompositionRoots.includes(sourceFeature);
        const isAllowed = (
          config.allowedFeatureDependencies[sourceFeature] ?? []
        ).includes(targetFeature);
        if (!isCompositionRoot && !isAllowed) {
          violations.push(
            `${relative(root, source)} cruza de ${sourceFeature} a ` +
              `${targetFeature} sin declararlo`,
          );
        }
      }
    }

    if (sourceLayer === "modules" && targetLayer === "modules") {
      const sourceModule = sourceParts[1];
      const targetModule = targetParts[1];
      if (
        sourceModule &&
        targetModule &&
        sourceModule !== targetModule &&
        source.includes(`${sep}${sourceModule}${sep}`)
      ) {
        moduleEdges.add(`${sourceModule} -> ${targetModule}`);
        violations.push(
          `${relative(root, source)} acopla los módulos ${sourceModule} y ` +
            `${targetModule}; coordine desde application`,
        );
      }
    }
  }
}

const visiting = new Set<string>();
const visited = new Set<string>();
const stack: string[] = [];

function detectCycles(file: string) {
  if (visiting.has(file)) {
    const cycleStart = stack.indexOf(file);
    const cycle = [...stack.slice(cycleStart), file]
      .map((path) => relative(sourceRoot, path))
      .join(" -> ");
    violations.push(`ciclo de imports: ${cycle}`);
    return;
  }
  if (visited.has(file)) return;
  visiting.add(file);
  stack.push(file);
  for (const target of graph.get(file) ?? []) detectCycles(target);
  stack.pop();
  visiting.delete(file);
  visited.add(file);
}

for (const file of files) detectCycles(file);
for (const moduleName of config.requiredDomainModules) {
  const prefix = join(sourceRoot, "modules", moduleName) + sep;
  if (!files.some((file) => file.startsWith(prefix))) {
    violations.push(`falta el módulo de dominio obligatorio: ${moduleName}`);
  }
}
const workspaceContract = readFileSync(
  join(sourceRoot, "domain/contracts/WorkspaceGateway.ts"),
  "utf8",
);
const workspaceData = workspaceContract.match(
  /export interface WorkspaceData \{([\s\S]*?)\n\}/,
)?.[1] ?? "";
for (const foreignField of ["user:", "region:", "organization:"]) {
  if (workspaceData.includes(foreignField)) {
    violations.push(
      `WorkspaceData volvió a apropiarse del contexto externo ${foreignField}`,
    );
  }
}
const workspaceAdapter = readFileSync(
  join(sourceRoot, "infrastructure/supabase/SupabaseCobraClaroGateway.ts"),
  "utf8",
);
for (const foreignTable of ['from("organizations")', 'from("profiles")']) {
  if (workspaceAdapter.includes(foreignTable)) {
    violations.push(
      `SupabaseCobraClaroGateway volvió a consultar ${foreignTable}`,
    );
  }
}
if (violations.length > 0) fail([...new Set(violations)]);

console.log(
  JSON.stringify(
    {
      status: "passed",
      files: files.length,
      importEdges: [...graph.values()].reduce(
        (total, targets) => total + targets.length,
        0,
      ),
      featureEdges: [...featureEdges].sort(),
      moduleEdges: [...moduleEdges].sort(),
      requiredDomainModules: config.requiredDomainModules,
      cycles: 0,
    },
    null,
    2,
  ),
);
