import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ensureEnvFile,
  findMissingVariables,
  parseEnvExample,
  parseEnvFile,
  runBootstrap,
  type Exec,
} from "./bootstrap-pilot";

const exampleContent = [
  "# Comentario previo",
  "VITE_APP_MODE=demo",
  "VITE_SUPABASE_URL=",
  "VITE_SUPABASE_PUBLISHABLE_KEY=",
  "VITE_DATA_REGION=south-america-west",
  "VITE_RELEASE_ID=development",
  "VITE_PUBLIC_APP_URL=http://localhost:5173",
  "VITE_PILOT_CAPABILITIES=dashboard,portfolio,clients,operations,analytics",
  "VITE_ALLOW_DEPLOYED_DEMO=false",
  "# SUPABASE_SECRET_KEYS=comentada",
  "",
].join("\n");

const exampleVariables = [
  "VITE_APP_MODE",
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "VITE_DATA_REGION",
  "VITE_RELEASE_ID",
  "VITE_PUBLIC_APP_URL",
  "VITE_PILOT_CAPABILITIES",
  "VITE_ALLOW_DEPLOYED_DEMO",
];

const productionEnv: Record<string, string> = {
  VITE_APP_MODE: "production",
  VITE_SUPABASE_URL: "https://piloto.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_piloto",
  VITE_DATA_REGION: "south-america-west",
  VITE_RELEASE_ID: "release-2031.1",
  VITE_PUBLIC_APP_URL: "https://app.example.com",
  VITE_PILOT_CAPABILITIES:
    "dashboard,portfolio,clients,operations,analytics",
  VITE_ALLOW_DEPLOYED_DEMO: "false",
  APP_ALLOWED_ORIGIN: "https://app.example.com",
  PORTAL_ALLOWED_ORIGIN: "https://app.example.com",
  TEAM_INVITE_REDIRECT_URL: "https://app.example.com/resumen",
  CLIENT_TELEMETRY_ALLOWED_ORIGIN: "https://app.example.com",
  DEPLOYMENT_REGION: "south-america-west",
  PRODUCTION_READINESS_MONITOR_ENABLED: "true",
  ...Object.fromEntries(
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
      "s".repeat(32),
    ]),
  ),
};

let root: string;
let savedEnv: NodeJS.ProcessEnv;

const migrationFixtureFiles = [
  "202607270001_first.sql",
  "202607270002_second.sql",
  "202607270003_third.sql",
];

beforeEach(() => {
  // Aísla el entorno del proceso: nada de lo que lea el módulo bajo prueba
  // puede filtrarse entre tests ni entre workers que compartan proceso.
  savedEnv = { ...process.env };
  root = mkdtempSync(join(tmpdir(), "bootstrap-pilot-"));
  writeFileSync(join(root, ".env.example"), exampleContent);
  const migrationsDir = join(root, "supabase", "migrations");
  mkdirSync(migrationsDir, { recursive: true });
  for (const file of migrationFixtureFiles) {
    writeFileSync(join(migrationsDir, file), "-- migration-mode: expand\n");
  }
});

afterEach(() => {
  process.env = savedEnv;
  rmSync(root, { recursive: true, force: true });
});

describe("parseEnvExample y parseEnvFile", () => {
  it("extrae solo las variables declaradas, ignorando comentarios", () => {
    expect(parseEnvExample(exampleContent)).toEqual(exampleVariables);
  });

  it("parsea KEY=VALUE y elimina comillas envolventes", () => {
    expect(
      parseEnvFile('A=1\n# B=2\nC="con espacios"\ninvalida\n'),
    ).toEqual({ A: "1", C: "con espacios" });
  });
});

describe("ensureEnvFile", () => {
  it("copia .env.example → .env cuando no existe", () => {
    expect(ensureEnvFile(root)).toBe("created");
    expect(readFileSync(join(root, ".env"), "utf8")).toBe(exampleContent);
  });

  it("es idempotente: no sobrescribe un .env existente", () => {
    expect(ensureEnvFile(root)).toBe("created");
    writeFileSync(join(root, ".env"), "VITE_APP_MODE=production\n");
    expect(ensureEnvFile(root)).toBe("existed");
    expect(readFileSync(join(root, ".env"), "utf8")).toBe(
      "VITE_APP_MODE=production\n",
    );
  });

  it("reporta la falta de la plantilla", () => {
    rmSync(join(root, ".env.example"));
    expect(ensureEnvFile(root)).toBe("missing-example");
  });
});

describe("findMissingVariables", () => {
  it("reporta las variables del ejemplo ausentes en el entorno", () => {
    const missing = findMissingVariables(
      { VITE_APP_MODE: "demo" },
      exampleVariables,
    );
    expect(missing.map((issue) => issue.variable)).toEqual(
      exampleVariables.filter((name) => name !== "VITE_APP_MODE"),
    );
  });

  it("en modo production exige valores para Supabase, región y release", () => {
    const missing = findMissingVariables(
      {
        ...Object.fromEntries(exampleVariables.map((name) => [name, ""])),
        VITE_APP_MODE: "production",
        VITE_RELEASE_ID: "development",
      },
      exampleVariables,
    );
    expect(missing.map((issue) => issue.variable)).toEqual([
      "VITE_SUPABASE_URL",
      "VITE_SUPABASE_PUBLISHABLE_KEY",
      "VITE_DATA_REGION",
      "VITE_RELEASE_ID",
    ]);
  });

  it("no agrega exigencias de valores fuera de production", () => {
    const env = Object.fromEntries(exampleVariables.map((name) => [name, ""]));
    expect(findMissingVariables(env, exampleVariables)).toEqual([]);
  });
});

describe("runBootstrap", () => {
  const migrationsApplied: Exec = () => ({ status: 0, stdout: "12\n", stderr: "" });

  interface FakeDb {
    tables: number;
    hasRegistry: boolean;
    registered: number;
    applyStatus?: number;
  }

  /** psql/bash simulados según el estado de registro private.schema_migrations. */
  function fakeDbExec(state: FakeDb, calls?: string[]): Exec {
    return (command, args) => {
      calls?.push(`${command} ${args[0] ?? ""}`);
      const sql = typeof args[2] === "string" ? args[2] : "";
      if (command === "psql" && args.includes("-XAtqc")) {
        if (sql.includes("from private.schema_migrations")) {
          return { status: 0, stdout: `${state.registered}\n`, stderr: "" };
        }
        if (sql.includes("schemaname = 'private'")) {
          return {
            status: 0,
            stdout: state.hasRegistry ? "1\n" : "0\n",
            stderr: "",
          };
        }
        if (sql.includes("schemaname in ('public','private')")) {
          return { status: 0, stdout: `${state.tables}\n`, stderr: "" };
        }
      }
      if (command === "bash") {
        return { status: state.applyStatus ?? 0, stdout: "", stderr: "" };
      }
      return { status: 0, stdout: "", stderr: "" };
    };
  }

  it("falla con mensajes accionables cuando faltan prerrequisitos", () => {
    const report = runBootstrap({ root, env: {}, exec: migrationsApplied });
    expect(report.ok).toBe(false);
    const failed = report.steps.filter((step) => step.status === "failed");
    expect(failed.map((step) => step.id)).toEqual([
      "pilot-config",
      "migrations",
    ]);
    expect(
      failed.find((step) => step.id === "migrations")?.detail,
    ).toContain("DATABASE_URL");
    expect(
      failed.find((step) => step.id === "pilot-config")?.detail,
    ).toContain("VITE_APP_MODE");
  });

  it("reporta las variables ausentes en un .env incompleto", () => {
    writeFileSync(join(root, ".env"), "VITE_APP_MODE=demo\n");
    const report = runBootstrap({ root, env: {}, exec: migrationsApplied });
    expect(report.ok).toBe(false);
    const envVars = report.steps.find((step) => step.id === "env-vars");
    expect(envVars?.status).toBe("failed");
    expect(envVars?.detail).toContain("VITE_SUPABASE_URL");
    expect(envVars?.detail).toContain("VITE_RELEASE_ID");
  });

  it("crea .env en la primera ejecución y no lo toca en la segunda", () => {
    const first = runBootstrap({ root, env: {}, exec: migrationsApplied });
    expect(
      first.steps.find((step) => step.id === "env-file"),
    ).toMatchObject({ status: "done" });
    const second = runBootstrap({ root, env: {}, exec: migrationsApplied });
    expect(
      second.steps.find((step) => step.id === "env-file"),
    ).toMatchObject({ status: "already-done" });
  });

  it("reporta las migraciones como ya aplicadas cuando el registro está al día", () => {
    const report = runBootstrap({
      root,
      env: { ...productionEnv, DATABASE_URL: "postgres://piloto" },
      exec: fakeDbExec({
        tables: 12,
        hasRegistry: true,
        registered: migrationFixtureFiles.length,
      }),
    });
    expect(report.ok).toBe(true);
    expect(
      report.steps.find((step) => step.id === "migrations"),
    ).toMatchObject({ status: "already-done" });
  });

  it("aplica solo las migraciones pendientes cuando el registro existe", () => {
    const calls: string[] = [];
    const report = runBootstrap({
      root,
      env: { ...productionEnv, DATABASE_URL: "postgres://piloto" },
      exec: fakeDbExec({ tables: 12, hasRegistry: true, registered: 1 }, calls),
    });
    expect(report.ok).toBe(true);
    expect(
      report.steps.find((step) => step.id === "migrations"),
    ).toMatchObject({ status: "done" });
    expect(calls.some((call) => call.startsWith("bash "))).toBe(true);
  });

  it("falla con mensaje accionable si hay tablas pero no registro", () => {
    const calls: string[] = [];
    const report = runBootstrap({
      root,
      env: { ...productionEnv, DATABASE_URL: "postgres://piloto" },
      exec: fakeDbExec(
        { tables: 7, hasRegistry: false, registered: 0 },
        calls,
      ),
    });
    expect(report.ok).toBe(false);
    const migrations = report.steps.find((step) => step.id === "migrations");
    expect(migrations?.status).toBe("failed");
    expect(migrations?.detail).toContain("private.schema_migrations");
    expect(calls.some((call) => call.startsWith("bash "))).toBe(false);
  });

  it("falla si no se puede consultar la base con psql", () => {
    const failing: Exec = () => ({
      status: 1,
      stdout: "",
      stderr: "connection refused",
    });
    const report = runBootstrap({
      root,
      env: { ...productionEnv, DATABASE_URL: "postgres://piloto" },
      exec: failing,
    });
    const migrations = report.steps.find((step) => step.id === "migrations");
    expect(migrations?.status).toBe("failed");
    expect(migrations?.detail).toContain("psql");
  });

  it("aplica migraciones sobre una base vacía y verifica RLS con --verify-db", () => {
    const calls: string[] = [];
    const exec = fakeDbExec(
      { tables: 0, hasRegistry: false, registered: 0 },
      calls,
    );
    const report = runBootstrap({
      root,
      env: { ...productionEnv, DATABASE_URL: "postgres://piloto" },
      verifyDb: true,
      exec,
    });
    expect(report.ok).toBe(true);
    expect(
      report.steps.find((step) => step.id === "migrations"),
    ).toMatchObject({ status: "done" });
    expect(
      report.steps.find((step) => step.id === "rls-verify"),
    ).toMatchObject({ status: "done" });
    // Todas las rutas se resuelven contra el root inyectable, no contra el cwd.
    expect(calls).toContain(
      `bash ${join(root, "scripts", "apply-database-migrations.sh")}`,
    );
  });

  it("siempre lista los pasos manuales del piloto", () => {
    const report = runBootstrap({ root, env: {}, exec: migrationsApplied });
    const manual = report.steps.filter((step) => step.status === "manual");
    expect(manual.map((step) => step.id)).toEqual([
      "manual:supabase-project",
      "manual:auth-users",
      "manual:meta-whatsapp",
      "manual:pse",
      "manual:pilot-run",
    ]);
  });
});
