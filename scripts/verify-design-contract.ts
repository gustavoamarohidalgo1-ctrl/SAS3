import { readFileSync } from "node:fs";
import { join } from "node:path";

function fail(message: string): never {
  throw new Error(`Design contract: ${message}`);
}

const root = process.cwd();
const main = readFileSync(join(root, "src/main.tsx"), "utf8");
const imports = [
  "styles.css", "workspace-refresh.css", "professional-workspace.css",
  "workspace-theme.css", "fintech-premium.css", "design-refinement.css",
  "feature-polish.css",
];
let previous = -1;
for (const file of imports) {
  const index = main.indexOf(file);
  if (index < 0) fail(`falta la capa ${file}`);
  if (index <= previous) fail(`orden incorrecto antes de ${file}`);
  previous = index;
}

const polish = readFileSync(join(root, "src/styles/feature-polish.css"), "utf8");
for (const selector of ["data-transparency", "data-presentation", "sidebar.is-collapsed",
  "metric-comparison", "portal-checkout-steps"]) {
  if (!polish.includes(selector)) fail(`falta el contrato ${selector}`);
}
if (main.includes("visual-elevation.css")) fail("se reintrodujo una capa visual redundante");

console.log(JSON.stringify({ status: "passed", layers: imports.length, contracts: 5 }));
