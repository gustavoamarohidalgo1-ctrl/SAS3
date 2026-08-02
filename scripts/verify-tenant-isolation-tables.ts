import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Verifica que toda tabla con columna organization_id (tenant-scoped) quede
// registrada en config/tenant-isolation-tables.json, que la lista no contenga
// tablas obsoletas y que cada tabla registrada tenga RLS habilitado.

export type MigrationSource = { name: string; content: string };

export type TableInventory = {
  // Tablas creadas por las migraciones (nombre sin esquema -> esquema).
  tables: Map<string, string>;
  // Tablas con columna organization_id en su bloque CREATE TABLE.
  tenantScoped: Set<string>;
  // Tablas con "enable row level security" en cualquier migración.
  rlsEnabled: Set<string>;
};

export type TenantIsolationVerification = {
  detected: string[];
  registered: string[];
  missing: string[];
  stale: string[];
  rlsDisabled: string[];
  failures: string[];
};

const IDENTIFIER = '["a-zA-Z_][\\w"$]*';
const createTablePattern = new RegExp(
  `create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?` +
    `(?:(public|private)\\s*\\.\\s*)?(${IDENTIFIER})`,
  "gi",
);
const rlsPattern = new RegExp(
  `alter\\s+table\\s+(?:if\\s+exists\\s+)?` +
    `(?:(public|private)\\s*\\.\\s*)?(${IDENTIFIER})\\s+` +
    `enable\\s+row\\s+level\\s+security`,
  "gi",
);

function normalizeIdentifier(raw: string) {
  return raw.replace(/^"|"$/g, "").toLowerCase();
}

// Extrae el bloque entre paréntesis que sigue al nombre de la tabla,
// contando paréntesis anidados para no cortar en defaults o checks.
function createTableBlock(sql: string, openParenIndex: number) {
  let depth = 0;
  for (let index = openParenIndex; index < sql.length; index += 1) {
    const char = sql[index];
    if (char === "(") depth += 1;
    if (char === ")") {
      depth -= 1;
      if (depth === 0) return sql.slice(openParenIndex + 1, index);
    }
  }
  return sql.slice(openParenIndex + 1);
}

export function analyzeMigrations(migrations: MigrationSource[]): TableInventory {
  const tables = new Map<string, string>();
  const tenantScoped = new Set<string>();
  const rlsEnabled = new Set<string>();
  for (const migration of migrations) {
    const sql = migration.content;
    createTablePattern.lastIndex = 0;
    rlsPattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = createTablePattern.exec(sql))) {
      const schema = (match[1] ?? "public").toLowerCase();
      const table = normalizeIdentifier(match[2]);
      tables.set(table, schema);
      const openParen = sql.indexOf("(", createTablePattern.lastIndex);
      if (openParen >= 0) {
        const block = createTableBlock(sql, openParen);
        if (/\borganization_id\b/u.test(block)) tenantScoped.add(table);
      }
    }
    while ((match = rlsPattern.exec(sql))) {
      rlsEnabled.add(normalizeIdentifier(match[2]));
    }
  }
  return { tables, tenantScoped, rlsEnabled };
}

export function verifyTenantIsolationTables(
  inventory: TableInventory,
  registered: string[],
): TenantIsolationVerification {
  const registeredSet = new Set(registered);
  const failures: string[] = [];

  // Las tablas del esquema private son internas; solo se exigen si ya están
  // registradas en la lista canónica.
  const detected = [...inventory.tenantScoped]
    .filter(
      (table) =>
        inventory.tables.get(table) !== "private" || registeredSet.has(table),
    )
    .sort();

  const missing = detected.filter((table) => !registeredSet.has(table));
  for (const table of missing) {
    failures.push(
      `${table}: declara organization_id y no está registrada en ` +
        "config/tenant-isolation-tables.json",
    );
  }

  const stale = registered
    .filter((table) => !inventory.tables.has(table))
    .sort();
  for (const table of stale) {
    failures.push(
      `${table}: registrada en config/tenant-isolation-tables.json pero ` +
        "ninguna migración la crea (lista obsoleta)",
    );
  }

  // Toda tabla tenant-scoped —detectada por organization_id o registrada en
  // la lista canónica— debe tener RLS habilitado en alguna migración.
  const tenantScopedTables = new Set([
    ...detected,
    ...registered.filter((table) => inventory.tables.has(table)),
  ]);
  const rlsDisabled = [...tenantScopedTables]
    .filter((table) => !inventory.rlsEnabled.has(table))
    .sort();
  for (const table of rlsDisabled) {
    failures.push(
      `${table}: es tenant-scoped y ninguna migración ejecuta ` +
        "enable row level security",
    );
  }

  return {
    detected,
    registered: [...registered].sort(),
    missing,
    stale,
    rlsDisabled,
    failures,
  };
}

const invokedPath = process.argv[1]
  ? pathToFileURL(process.argv[1]).href
  : undefined;
if (import.meta.url === invokedPath) {
  const root = process.cwd();
  const migrationsDir = join(root, "supabase/migrations");
  const migrations: MigrationSource[] = readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map((file) => ({
      name: file,
      content: readFileSync(join(migrationsDir, file), "utf8"),
    }));
  const registered = JSON.parse(
    readFileSync(join(root, "config/tenant-isolation-tables.json"), "utf8"),
  ) as string[];
  const result = verifyTenantIsolationTables(
    analyzeMigrations(migrations),
    registered,
  );
  console.log(
    JSON.stringify(
      {
        status: result.failures.length ? "failed" : "passed",
        migrations: migrations.length,
        ...result,
      },
      null,
      2,
    ),
  );
  if (result.failures.length) process.exit(1);
}
