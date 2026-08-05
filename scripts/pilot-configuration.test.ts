import { describe, expect, it } from "vitest";
import { validatePilotConfiguration } from "./pilot-configuration";

const workerSecretsFixture = Object.fromEntries(
  [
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
  ].map((name) => [
    `WORKER_SECRET_${name.toUpperCase().replaceAll("-", "_")}`,
    "a".repeat(32),
  ]),
);

const validEnvironment = {
  VITE_APP_MODE: "production",
  VITE_SUPABASE_URL: "https://project.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  VITE_PUBLIC_APP_URL: "https://app.example.test",
  APP_ALLOWED_ORIGIN: "https://app.example.test",
  PORTAL_ALLOWED_ORIGIN: "https://app.example.test",
  TEAM_INVITE_REDIRECT_URL: "https://app.example.test/resumen",
  CLIENT_TELEMETRY_ALLOWED_ORIGIN: "https://app.example.test",
  ...workerSecretsFixture,
  VITE_DATA_REGION: "south-america-west",
  DEPLOYMENT_REGION: "south-america-west",
  VITE_RELEASE_ID: "sha256-0123456789abcdef",
  PRODUCTION_READINESS_MONITOR_ENABLED: "true",
  VITE_PILOT_CAPABILITIES:
    "dashboard,portfolio,clients,operations,analytics",
} satisfies NodeJS.ProcessEnv;

describe("validatePilotConfiguration", () => {
  it("accepts a complete production pilot configuration", () => {
    expect(validatePilotConfiguration(validEnvironment)).toEqual([]);
  });

  it("reports every missing production gate without exposing values", () => {
    const issues = validatePilotConfiguration({
      ...validEnvironment,
      VITE_APP_MODE: "demo",
      VITE_PUBLIC_APP_URL: "http://localhost:5173",
      DEPLOYMENT_REGION: "north-america",
      VITE_RELEASE_ID: "development",
      PRODUCTION_READINESS_MONITOR_ENABLED: "false",
    });
    expect(issues.map((issue) => issue.variable)).toEqual(
      expect.arrayContaining([
        "VITE_APP_MODE",
        "VITE_PUBLIC_APP_URL",
        "DEPLOYMENT_REGION",
        "VITE_RELEASE_ID",
        "PRODUCTION_READINESS_MONITOR_ENABLED",
      ]),
    );
    expect(JSON.stringify(issues)).not.toContain("sb_publishable_test");
  });

  it("accepts organization-scoped WhatsApp credentials", () => {
    expect(
      validatePilotConfiguration(
        {
          ...validEnvironment,
          META_VERIFY_TOKEN: "verify-token-1234",
          META_APP_SECRET: "application-secret-1234",
          MESSAGE_PROVIDER_CREDENTIALS: JSON.stringify({
            "organization-id": {
              providerKey: "meta-whatsapp-v1",
              token: "provider-token-1234",
            },
          }),
          VITE_PILOT_CAPABILITIES:
            "dashboard,portfolio,clients,operations,analytics,messages",
        },
        { requireWhatsApp: true },
      ),
    ).toEqual([]);
  });

  it("fails closed when WhatsApp credentials are absent or malformed", () => {
    const issues = validatePilotConfiguration(validEnvironment, {
      requireWhatsApp: true,
    });
    expect(issues.map((issue) => issue.variable)).toEqual([
      "VITE_PILOT_CAPABILITIES",
      "META_VERIFY_TOKEN",
      "META_APP_SECRET",
      "MESSAGE_PROVIDER_CREDENTIALS",
    ]);
  });

  it("exige un alcance explícito y rechaza capacidades desconocidas", () => {
    expect(
      validatePilotConfiguration({
        ...validEnvironment,
        VITE_PILOT_CAPABILITIES: "",
      }).map((issue) => issue.variable),
    ).toContain("VITE_PILOT_CAPABILITIES");
    expect(
      validatePilotConfiguration({
        ...validEnvironment,
        VITE_PILOT_CAPABILITIES: "dashboard,unknown",
      })[0],
    ).toEqual({
      variable: "VITE_PILOT_CAPABILITIES",
      message: "contiene capacidades desconocidas: unknown",
    });
  });
});
