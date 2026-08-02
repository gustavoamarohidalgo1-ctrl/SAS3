import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { validatePilotConfiguration } from "./pilot-configuration";

export type StepStatus =
  | "done"
  | "already-done"
  | "skipped"
  | "failed"
  | "manual";

export interface BootstrapStep {
  id: string;
  status: StepStatus;
  detail: string;
}

export interface BootstrapReport {
  ok: boolean;
  steps: BootstrapStep[];
}

export interface ExecResult {
  status: number;
  stdout: string;
  stderr: string;
}

export type Exec = (
  command: string,
  args: string[],
  env?: Record<string, string | undefined>,
) => ExecResult;

export interface BootstrapOptions {
  root: string;
  env: Record<string, string | undefined>;
  requireWhatsApp?: boolean;
  verifyDb?: boolean;
  exec?: Exec;
}

const defaultExec: Exec = (command, args, env) => {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    env: env ? { ...process.env, ...env } : process.env,
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? String(result.error ?? ""),
  };
};

/** Variables declaradas (no comentadas) en un archivo .env de ejemplo. */
export function parseEnvExample(content: string): string[] {
  return content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^[A-Z][A-Z0-9_]*=/u.test(line))
    .map((line) => line.slice(0, line.indexOf("=")));
}

/** Parseo mínimo de KEY=VALUE; sin dependencia de dotenv. */
export function parseEnvFile(content: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const rawLine of content.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/u.exec(line);
    if (!match) continue;
    values[match[1]] = match[2].trim().replace(/^"|"$/gu, "");
  }
  return values;
}

export type EnvFileStatus = "created" | "existed" | "missing-example";

/** Copia .env.example → .env solo si .env no existe; nunca lo sobrescribe. */
export function ensureEnvFile(root: string): EnvFileStatus {
  const envPath = join(root, ".env");
  if (existsSync(envPath)) return "existed";
  const examplePath = join(root, ".env.example");
  if (!existsSync(examplePath)) return "missing-example";
  copyFileSync(examplePath, envPath);
  return "created";
}

export interface MissingVariable {
  variable: string;
  message: string;
}

/**
 * Verifica que las variables del ejemplo estén presentes y, en modo
 * production, que los valores críticos del piloto estén configurados.
 */
export function findMissingVariables(
  env: Record<string, string | undefined>,
  exampleVariables: string[],
): MissingVariable[] {
  const missing: MissingVariable[] = [];
  for (const name of exampleVariables) {
    if (env[name] === undefined) {
      missing.push({ variable: name, message: "no está definida en .env" });
    }
  }
  if (env.VITE_APP_MODE?.trim() !== "production") return missing;

  const value = (name: string) => env[name]?.trim() ?? "";
  if (!value("VITE_SUPABASE_URL")) {
    missing.push({
      variable: "VITE_SUPABASE_URL",
      message: "production requiere la URL del proyecto Supabase",
    });
  }
  if (!value("VITE_SUPABASE_PUBLISHABLE_KEY") && !value("VITE_SUPABASE_ANON_KEY")) {
    missing.push({
      variable: "VITE_SUPABASE_PUBLISHABLE_KEY",
      message: "production requiere la clave pública de Supabase",
    });
  }
  if (!value("VITE_DATA_REGION")) {
    missing.push({
      variable: "VITE_DATA_REGION",
      message: "production requiere la región de datos",
    });
  }
  const releaseId = value("VITE_RELEASE_ID");
  if (!releaseId || ["development", "latest"].includes(releaseId)) {
    missing.push({
      variable: "VITE_RELEASE_ID",
      message: "production requiere un identificador de artefacto inmutable",
    });
  }
  return missing;
}

const manualChecklist: Array<{ id: string; detail: string }> = [
  {
    id: "manual:supabase-project",
    detail:
      "Crear el proyecto Supabase en la región del piloto y copiar URL y publishable key a .env",
  },
  {
    id: "manual:auth-users",
    detail:
      "Crear los usuarios Auth del piloto (organización, operador y cliente de prueba)",
  },
  {
    id: "manual:meta-whatsapp",
    detail:
      "Configurar la cuenta de Meta/WhatsApp Business (validable con --require-whatsapp)",
  },
  {
    id: "manual:pse",
    detail: "Configurar las cuentas del proveedor de pagos (PSE)",
  },
  {
    id: "manual:pilot-run",
    detail:
      "Ejecutar el piloto importando una cartera real (ver examples/cartera.csv)",
  },
];

/** Ejecuta una consulta escalar con psql y la interpreta como entero. */
function queryCount(
  exec: Exec,
  databaseUrl: string,
  sql: string,
): number | undefined {
  const result = exec("psql", [databaseUrl, "-XAtqc", sql]);
  if (result.status !== 0) return undefined;
  const count = Number(result.stdout.trim());
  return Number.isFinite(count) ? count : undefined;
}

/** Migraciones versionadas presentes en supabase/migrations/. */
function countMigrationFiles(root: string): number {
  return readdirSync(join(root, "supabase", "migrations")).filter((file) =>
    /^\d{12,14}_[a-z0-9_]+\.sql$/u.test(file),
  ).length;
}

const registryTableQuery =
  "select count(*) from pg_tables where schemaname = 'private' and tablename = 'schema_migrations'";
const userTablesQuery =
  "select count(*) from pg_tables where schemaname in ('public','private')";
const registeredMigrationsQuery =
  "select count(*) from private.schema_migrations";

export function runBootstrap(options: BootstrapOptions): BootstrapReport {
  const exec = options.exec ?? defaultExec;
  const steps: BootstrapStep[] = [];

  // 1. Archivo .env: idempotente, nunca sobrescribe uno existente.
  const envStatus = ensureEnvFile(options.root);
  if (envStatus === "missing-example") {
    steps.push({
      id: "env-file",
      status: "failed",
      detail: "no existe .env.example; restaura la plantilla antes de continuar",
    });
    return finish(steps);
  }
  steps.push({
    id: "env-file",
    status: envStatus === "created" ? "done" : "already-done",
    detail:
      envStatus === "created"
        ? "se copió .env.example → .env; rellena sus valores antes de continuar"
        : ".env ya existía; no se modificó",
  });

  const envPath = join(options.root, ".env");
  const fileEnv = existsSync(envPath)
    ? parseEnvFile(readFileSync(envPath, "utf8"))
    : {};
  // El entorno del proceso tiene precedencia sobre el archivo.
  const env: Record<string, string | undefined> = { ...fileEnv, ...options.env };

  // 2. Variables requeridas según .env.example.
  const exampleVariables = parseEnvExample(
    readFileSync(join(options.root, ".env.example"), "utf8"),
  );
  const missing = findMissingVariables(env, exampleVariables);
  steps.push(
    missing.length
      ? {
          id: "env-vars",
          status: "failed",
          detail: missing
            .map((issue) => `${issue.variable}: ${issue.message}`)
            .join("; "),
        }
      : {
          id: "env-vars",
          status: "done",
          detail: "variables requeridas presentes según .env.example",
        },
  );

  // 3. Validación de configuración del piloto (reutiliza pilot-configuration).
  const configIssues = validatePilotConfiguration(env, {
    requireWhatsApp: options.requireWhatsApp ?? false,
  });
  steps.push(
    configIssues.length
      ? {
          id: "pilot-config",
          status: "failed",
          detail: configIssues
            .map((issue) => `${issue.variable}: ${issue.message}`)
            .join("; "),
        }
      : {
          id: "pilot-config",
          status: "done",
          detail: options.requireWhatsApp
            ? "configuración del piloto y de WhatsApp válida"
            : "configuración del piloto válida",
        },
  );

  // 4. Migraciones: apply-database-migrations.sh es idempotente y confía en
  // el registro private.schema_migrations. Base vacía → aplica todo; con
  // registro → aplica solo las pendientes (ya al día → already-done); sin
  // registro y con tablas → base a medio migrar, error accionable.
  const databaseUrl = env.DATABASE_URL?.trim() ?? "";
  const applyMigrations = (): BootstrapStep => {
    const applied = exec(
      "bash",
      [join(options.root, "scripts", "apply-database-migrations.sh")],
      env,
    );
    return applied.status === 0
      ? {
          id: "migrations",
          status: "done",
          detail: "migraciones aplicadas con apply-database-migrations.sh",
        }
      : {
          id: "migrations",
          status: "failed",
          detail: `falló apply-database-migrations.sh: ${applied.stderr.trim()}`,
        };
  };
  if (!databaseUrl) {
    steps.push({
      id: "migrations",
      status: "failed",
      detail:
        "define DATABASE_URL (cadena de conexión del proyecto Supabase) para aplicar las migraciones",
    });
  } else {
    const tables = queryCount(exec, databaseUrl, userTablesQuery);
    const hasRegistry =
      tables === undefined
        ? undefined
        : queryCount(exec, databaseUrl, registryTableQuery);
    if (tables === undefined || hasRegistry === undefined) {
      steps.push({
        id: "migrations",
        status: "failed",
        detail:
          "no se pudo consultar la base con psql; verifica DATABASE_URL y que psql esté instalado",
      });
    } else if (hasRegistry === 0 && tables > 0) {
      steps.push({
        id: "migrations",
        status: "failed",
        detail:
          `la base contiene ${tables} tablas pero no tiene registro private.schema_migrations ` +
          "(base a medio migrar): restaura una base vacía y reaplica, o registra " +
          "manualmente las migraciones ya aplicadas con su checksum SHA-256",
      });
    } else if (hasRegistry > 0) {
      const registered = queryCount(exec, databaseUrl, registeredMigrationsQuery);
      if (registered === undefined) {
        steps.push({
          id: "migrations",
          status: "failed",
          detail:
            "no se pudo leer el registro private.schema_migrations; verifica los permisos de la base",
        });
      } else {
        const pending = countMigrationFiles(options.root) - registered;
        if (pending <= 0) {
          steps.push({
            id: "migrations",
            status: "already-done",
            detail: `las ${registered} migraciones ya están registradas en private.schema_migrations`,
          });
        } else {
          steps.push(applyMigrations());
        }
      }
    } else {
      steps.push(applyMigrations());
    }
  }

  // 5. Verificación RLS opcional (equivalente a npm run test:db).
  if (!options.verifyDb) {
    steps.push({
      id: "rls-verify",
      status: "skipped",
      detail: "usa --verify-db para ejecutar supabase/tests/rls_isolation.sql",
    });
  } else if (!databaseUrl) {
    steps.push({
      id: "rls-verify",
      status: "failed",
      detail: "define DATABASE_URL para ejecutar supabase/tests/rls_isolation.sql",
    });
  } else {
    const verified = exec("psql", [
      databaseUrl,
      "-v",
      "ON_ERROR_STOP=1",
      "-f",
      join(options.root, "supabase", "tests", "rls_isolation.sql"),
    ]);
    steps.push(
      verified.status === 0
        ? {
            id: "rls-verify",
            status: "done",
            detail: "rls_isolation.sql ejecutado sin errores",
          }
        : {
            id: "rls-verify",
            status: "failed",
            detail: `falló rls_isolation.sql: ${verified.stderr.trim()}`,
          },
    );
  }

  return finish(steps);
}

function finish(steps: BootstrapStep[]): BootstrapReport {
  return {
    ok: steps.every((step) => step.status !== "failed"),
    steps: [...steps, ...manualChecklist.map((item) => ({ ...item, status: "manual" as const }))],
  };
}

const statusLabel: Record<StepStatus, string> = {
  done: "hecho",
  "already-done": "ya estaba hecho",
  skipped: "omitido",
  failed: "PENDIENTE",
  manual: "manual",
};

const usage = `Uso: tsx scripts/bootstrap-pilot.ts [--require-whatsapp] [--verify-db] [--help]

Orquesta el arranque de un piloto CobraClaro de forma idempotente:
  1. Copia .env.example → .env si no existe (nunca sobrescribe).
  2. Verifica las variables requeridas según .env.example.
  3. Valida la configuración del piloto (scripts/check-pilot-configuration.ts).
  4. Aplica las migraciones pendientes según el registro private.schema_migrations
     (base vacía → todas; sin registro y con tablas → error accionable).
  5. Con --verify-db ejecuta supabase/tests/rls_isolation.sql (igual que test:db).

Flags:
  --require-whatsapp  exige también la configuración de Meta/WhatsApp
  --verify-db         ejecuta la prueba de aislamiento RLS contra la base
  --help              muestra esta ayuda

Sale con código 0 solo si todos los prerrequisitos automatizables están
completos; con código 1 imprime los pasos pendientes y cómo resolverlos.`;

const invokedPath = process.argv[1]
  ? pathToFileURL(process.argv[1]).href
  : undefined;
if (import.meta.url === invokedPath) {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log(usage);
  } else {
    const report = runBootstrap({
      root: process.cwd(),
      env: process.env,
      requireWhatsApp: args.includes("--require-whatsapp"),
      verifyDb: args.includes("--verify-db"),
    });
    console.log("CobraClaro — arranque de piloto\n");
    for (const step of report.steps.filter((s) => s.status !== "manual")) {
      console.log(`[${statusLabel[step.status]}] ${step.id}: ${step.detail}`);
    }
    console.log("\nPasos que no se pueden automatizar:");
    for (const step of report.steps.filter((s) => s.status === "manual")) {
      console.log(`  - ${step.detail}`);
    }
    console.log(
      `\nEstado: ${report.ok ? "prerrequisitos automatizables completos" : "faltan prerrequisitos; revisa los pasos PENDIENTES"}`,
    );
    process.exitCode = report.ok ? 0 : 1;
  }
}
