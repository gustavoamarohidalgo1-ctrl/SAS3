import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

type ManifestEntry = {
  file: string;
  imports?: string[];
  isDynamicEntry?: boolean;
  isEntry?: boolean;
  src?: string;
};

const manifestPath = join(process.cwd(), "dist/.vite/manifest.json");
const manifest = JSON.parse(
  readFileSync(manifestPath, "utf8"),
) as Record<string, ManifestEntry>;

const featureSources = [
  "src/features/analytics/AnalyticsView.tsx",
  "src/features/automation/AutomationView.tsx",
  "src/features/clients/ClientsView.tsx",
  "src/features/dashboard/DashboardView.tsx",
  "src/features/invoicing/PortfolioView.tsx",
  "src/features/messaging/MessagesView.tsx",
  "src/features/operations/OperationsView.tsx",
  "src/features/portal/CustomerPortalView.tsx",
  "src/features/reconciliation/ReconciliationView.tsx",
  "src/features/settings/SettingsView.tsx",
  "src/features/tax/TaxDocumentReviewPanel.tsx",
  "src/features/vision/VisionView.tsx",
] as const;

function fail(message: string): never {
  throw new Error(`Feature chunk gate: ${message}`);
}

function assetBytes(entry: ManifestEntry): number {
  return statSync(join(process.cwd(), "dist", entry.file)).size;
}

const appEntry = Object.values(manifest).find((candidate) => candidate.isEntry);
if (!appEntry) fail("no se encontró el entrypoint de la aplicación");

const featureEntries = featureSources.map((source) => {
  const candidate =
    manifest[source] ??
    Object.values(manifest).find((value) => value.src === source);
  if (!candidate) fail(`falta ${source} en el manifiesto`);
  if (!candidate.isDynamicEntry) {
    fail(`${source} dejó de ser una entrada dinámica`);
  }
  if (!candidate.file.endsWith(".js")) {
    fail(`${source} no produjo un artefacto JavaScript`);
  }
  return { source, entry: candidate };
});

const distinctChunks = new Set(
  featureEntries.map(({ entry }) => entry.file),
);
if (distinctChunks.size !== featureSources.length) {
  fail("dos o más capacidades volvieron a compartir el mismo entrypoint");
}

const maxFeatureBytes = 100 * 1024;
for (const { source, entry } of featureEntries) {
  const bytes = assetBytes(entry);
  if (bytes > maxFeatureBytes) {
    fail(`${source} pesa ${bytes} bytes; el límite es ${maxFeatureBytes}`);
  }
}

const maxInitialBytes = 280 * 1024;
const initialBytes = assetBytes(appEntry);
if (initialBytes > maxInitialBytes) {
  fail(
    `el entrypoint inicial pesa ${initialBytes} bytes; el límite es ${maxInitialBytes}`,
  );
}

console.log(
  JSON.stringify(
    {
      status: "passed",
      featureChunks: distinctChunks.size,
      initialBytes,
      initialBudgetBytes: maxInitialBytes,
      largestFeatureBytes: Math.max(
        ...featureEntries.map(({ entry }) => assetBytes(entry)),
      ),
      featureBudgetBytes: maxFeatureBytes,
    },
    null,
    2,
  ),
);
