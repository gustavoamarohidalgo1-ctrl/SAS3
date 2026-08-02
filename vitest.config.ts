import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [
      "e2e/**",
      "e2e-integration/**",
      "node_modules/**",
      "dist/**",
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary", "html"],
      reportsDirectory: "coverage",
      include: [
        "src/**/*.{ts,tsx}",
        "shared/**/*.{ts,js}",
        "sdk/**/*.ts",
        "scripts/**/*.ts",
        "supabase/functions/_shared/**/*.ts",
      ],
      exclude: [
        "**/*.test.{ts,tsx,js}",
        "**/*.spec.{ts,tsx,js}",
        "**/*.d.ts",
        "src/main.tsx",
      ],
      thresholds: {
        statements: 45.7,
        branches: 45.5,
        functions: 45.5,
        lines: 47.1,
        "src/domain/**": {
          statements: 85,
          branches: 75,
          functions: 95,
          lines: 85,
        },
        "shared/**": {
          statements: 89,
          branches: 86,
          functions: 98,
          lines: 89,
        },
        "sdk/**": {
          statements: 88,
          branches: 77,
          functions: 95,
          lines: 88,
        },
        "src/features/**": {
          statements: 37,
          branches: 30,
          functions: 32,
          lines: 37,
        },
      },
    },
  },
});
