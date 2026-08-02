import { defineConfig, devices } from "@playwright/test";

const required = [
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "VITE_DATA_REGION",
  "VITE_RELEASE_ID",
  "E2E_USER_EMAIL",
  "E2E_USER_PASSWORD",
] as const;

const missing = required.filter((name) => !process.env[name]);
if (missing.length) {
  throw new Error(
    `Falta configuración para E2E Supabase: ${missing.join(", ")}.`,
  );
}

export default defineConfig({
  testDir: "./e2e-integration",
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://127.0.0.1:4174",
    trace: "on-first-retry",
  },
  projects: [
    { name: "supabase-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "supabase-mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4174",
    url: "http://127.0.0.1:4174",
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      ...process.env,
      VITE_APP_MODE: "production",
    },
  },
});
