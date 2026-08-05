export interface ConfigurationIssue {
  variable: string;
  message: string;
}

const regions = new Set(["south-america-west", "north-america"]);
const pilotCapabilities = new Set([
  "dashboard",
  "portfolio",
  "clients",
  "commercial",
  "messages",
  "operations",
  "portal",
  "automation",
  "analytics",
  "vision",
  "settings",
]);

// Workers programados con secreto propio (véase docs/WORKER_SCHEDULING.md).
const workerSecretVariables = [
  "process-outbox",
  "process-messages",
  "process-bank-sync",
  "process-tax-sync",
  "process-collection-automation",
  "process-retention",
  "process-regional-analytics",
  "process-portfolio-imports",
  "process-secure-documents",
  "process-template-submissions",
].map((name) => `WORKER_SECRET_${name.toUpperCase().replaceAll("-", "_")}`);

function value(env: NodeJS.ProcessEnv, name: string) {
  return env[name]?.trim() ?? "";
}

function requireValue(
  env: NodeJS.ProcessEnv,
  issues: ConfigurationIssue[],
  name: string,
  minimumLength = 1,
) {
  if (value(env, name).length < minimumLength) {
    issues.push({ variable: name, message: "falta o es demasiado corto" });
  }
}

function requireHttpsUrl(
  env: NodeJS.ProcessEnv,
  issues: ConfigurationIssue[],
  name: string,
) {
  try {
    const url = new URL(value(env, name));
    if (url.protocol !== "https:") throw new Error("not HTTPS");
  } catch {
    issues.push({ variable: name, message: "debe ser una URL HTTPS válida" });
  }
}

function hasValidCredentialMap(raw: string) {
  if (!raw) return false;
  try {
    const credentials = JSON.parse(raw) as unknown;
    if (
      !credentials ||
      typeof credentials !== "object" ||
      Array.isArray(credentials)
    ) {
      return false;
    }
    return Object.values(credentials).some(
      (entry) =>
        entry &&
        typeof entry === "object" &&
        "providerKey" in entry &&
        "token" in entry &&
        typeof entry.providerKey === "string" &&
        typeof entry.token === "string" &&
        entry.providerKey.length > 0 &&
        entry.token.length >= 16,
    );
  } catch {
    return false;
  }
}

export function validatePilotConfiguration(
  env: NodeJS.ProcessEnv,
  options: { requireWhatsApp?: boolean } = {},
) {
  const issues: ConfigurationIssue[] = [];
  if (value(env, "VITE_APP_MODE") !== "production") {
    issues.push({
      variable: "VITE_APP_MODE",
      message: "debe ser production",
    });
  }
  requireHttpsUrl(env, issues, "VITE_SUPABASE_URL");
  if (
    !value(env, "VITE_SUPABASE_PUBLISHABLE_KEY") &&
    !value(env, "VITE_SUPABASE_ANON_KEY")
  ) {
    issues.push({
      variable: "VITE_SUPABASE_PUBLISHABLE_KEY",
      message: "falta la clave pública de Supabase",
    });
  }
  requireHttpsUrl(env, issues, "VITE_PUBLIC_APP_URL");
  requireHttpsUrl(env, issues, "APP_ALLOWED_ORIGIN");
  requireHttpsUrl(env, issues, "PORTAL_ALLOWED_ORIGIN");
  requireHttpsUrl(env, issues, "TEAM_INVITE_REDIRECT_URL");
  requireHttpsUrl(env, issues, "CLIENT_TELEMETRY_ALLOWED_ORIGIN");
  // Cada worker exige su propio secreto (véase docs/WORKER_SCHEDULING.md).
  for (const variable of workerSecretVariables) {
    requireValue(env, issues, variable, 32);
  }

  const browserRegion = value(env, "VITE_DATA_REGION");
  const serverRegion = value(env, "DEPLOYMENT_REGION");
  if (!regions.has(browserRegion)) {
    issues.push({
      variable: "VITE_DATA_REGION",
      message: "no es una región admitida",
    });
  }
  if (!regions.has(serverRegion)) {
    issues.push({
      variable: "DEPLOYMENT_REGION",
      message: "no es una región admitida",
    });
  } else if (browserRegion && browserRegion !== serverRegion) {
    issues.push({
      variable: "DEPLOYMENT_REGION",
      message: "no coincide con VITE_DATA_REGION",
    });
  }

  const releaseId = value(env, "VITE_RELEASE_ID");
  if (!releaseId || ["development", "latest"].includes(releaseId)) {
    issues.push({
      variable: "VITE_RELEASE_ID",
      message: "debe identificar un artefacto inmutable",
    });
  }
  if (value(env, "PRODUCTION_READINESS_MONITOR_ENABLED") !== "true") {
    issues.push({
      variable: "PRODUCTION_READINESS_MONITOR_ENABLED",
      message: "debe ser true",
    });
  }

  const configuredCapabilities = value(env, "VITE_PILOT_CAPABILITIES")
    .split(",")
    .map((capability) => capability.trim())
    .filter(Boolean);
  if (configuredCapabilities.length === 0) {
    issues.push({
      variable: "VITE_PILOT_CAPABILITIES",
      message: "debe declarar explícitamente el alcance visible del piloto",
    });
  } else {
    const unknown = configuredCapabilities.filter(
      (capability) => !pilotCapabilities.has(capability),
    );
    if (unknown.length > 0) {
      issues.push({
        variable: "VITE_PILOT_CAPABILITIES",
        message: `contiene capacidades desconocidas: ${unknown.join(", ")}`,
      });
    }
  }

  if (options.requireWhatsApp) {
    if (!configuredCapabilities.includes("messages")) {
      issues.push({
        variable: "VITE_PILOT_CAPABILITIES",
        message: "debe incluir messages cuando WhatsApp forma parte del piloto",
      });
    }
    requireValue(env, issues, "META_VERIFY_TOKEN", 16);
    requireValue(env, issues, "META_APP_SECRET", 16);
    const brokerConfigured = hasValidCredentialMap(
      value(env, "MESSAGE_PROVIDER_CREDENTIALS"),
    );
    const legacyConfigured =
      value(env, "META_WHATSAPP_TOKEN").length >= 16 &&
      value(env, "META_PHONE_NUMBER_ID").length > 0;
    if (!brokerConfigured && !legacyConfigured) {
      issues.push({
        variable: "MESSAGE_PROVIDER_CREDENTIALS",
        message:
          "requiere una credencial por organización o el par legado de Meta",
      });
    }
  }

  return issues;
}
