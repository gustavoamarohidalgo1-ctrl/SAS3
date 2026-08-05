import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export type LegalControlId =
  | "dataProtection"
  | "consumerCollections"
  | "whatsappConsent"
  | "crossBorderTransfer";

interface LegalControl {
  status?: unknown;
  reviewedAt?: unknown;
  expiresAt?: unknown;
  reviewer?: unknown;
  evidenceUri?: unknown;
}

interface LegalManifest {
  schemaVersion?: unknown;
  jurisdiction?: unknown;
  controls?: Partial<Record<LegalControlId, LegalControl>>;
}

export interface LegalReadinessReport {
  status: "passed" | "failed";
  jurisdiction: string;
  requiredControls: LegalControlId[];
  issues: Array<{ control: LegalControlId | "manifest"; message: string }>;
}

const allControls: LegalControlId[] = [
  "dataProtection",
  "consumerCollections",
  "whatsappConsent",
  "crossBorderTransfer",
];

function requiredControls(env: Record<string, string | undefined>) {
  const capabilities = new Set(
    (env.VITE_PILOT_CAPABILITIES ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  );
  const required: LegalControlId[] = ["dataProtection", "consumerCollections"];
  if (capabilities.has("messages")) required.push("whatsappConsent");
  if (env.PILOT_CROSS_BORDER_DATA === "true") required.push("crossBorderTransfer");
  return required;
}

function validEvidenceUri(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "evidence:";
  } catch {
    return false;
  }
}

export function evaluateLegalReadiness(
  manifest: LegalManifest,
  env: Record<string, string | undefined>,
  now = new Date(),
): LegalReadinessReport {
  const jurisdiction =
    typeof manifest.jurisdiction === "string" ? manifest.jurisdiction : "unknown";
  const required = requiredControls(env);
  const issues: LegalReadinessReport["issues"] = [];
  if (manifest.schemaVersion !== 1 || jurisdiction !== "PE" || !manifest.controls) {
    issues.push({
      control: "manifest",
      message: "El manifiesto debe usar schemaVersion 1 y jurisdicción PE.",
    });
  }

  for (const id of required) {
    const control = manifest.controls?.[id];
    if (!control || control.status !== "approved") {
      issues.push({
        control: id,
        message: "requiere aprobación expresa de asesoría legal local",
      });
      continue;
    }
    if (typeof control.reviewer !== "string" || !control.reviewer.trim()) {
      issues.push({ control: id, message: "falta el responsable de la revisión" });
    }
    if (!validEvidenceUri(control.evidenceUri)) {
      issues.push({ control: id, message: "falta una URI de evidencia válida" });
    }
    const reviewedAt =
      typeof control.reviewedAt === "string" ? new Date(control.reviewedAt) : null;
    const expiresAt =
      typeof control.expiresAt === "string" ? new Date(control.expiresAt) : null;
    if (!reviewedAt || Number.isNaN(reviewedAt.valueOf()) || reviewedAt > now) {
      issues.push({ control: id, message: "reviewedAt no es una fecha válida" });
    }
    if (!expiresAt || Number.isNaN(expiresAt.valueOf()) || expiresAt <= now) {
      issues.push({ control: id, message: "la aprobación venció o no tiene expiración" });
    }
  }

  return {
    status: issues.length ? "failed" : "passed",
    jurisdiction,
    requiredControls: required,
    issues,
  };
}

export function loadLegalReadiness(root: string, env: NodeJS.ProcessEnv) {
  const path = join(root, "config", "pilot-legal-readiness.json");
  const manifest = JSON.parse(readFileSync(path, "utf8")) as LegalManifest;
  return evaluateLegalReadiness(manifest, env);
}

const invokedPath = process.argv[1] ? pathToFileURL(process.argv[1]).href : undefined;
if (import.meta.url === invokedPath) {
  try {
    const report = loadLegalReadiness(process.cwd(), process.env);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.status === "passed" ? 0 : 1;
  } catch (cause) {
    console.error(JSON.stringify({
      status: "failed",
      issues: [{
        control: "manifest",
        message: cause instanceof Error ? cause.message : "No se pudo leer el manifiesto.",
      }],
    }, null, 2));
    process.exitCode = 1;
  }
}

export const legalControlIds = allControls;
