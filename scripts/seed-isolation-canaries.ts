/**
 * Idempotent canary seeder for the regional tenant-isolation assessment.
 *
 * The weekly assessment (scripts/regional-tenant-isolation.ts, driven by
 * .github/workflows/tenant-isolation-assessment.yml) requires every table in
 * config/tenant-isolation-tables.json to contain at least one row per canary
 * organization; otherwise it fails with "lacks the required canary row".
 * This script keeps that precondition true automatically:
 *
 *   - The table inventory is read from config/tenant-isolation-tables.json at
 *     runtime. There is intentionally NO hardcoded table list here, so adding
 *     a table to the manifest automatically extends seeding coverage.
 *   - For each (table, canary organization) pair it inspects
 *     information_schema.columns and generates a minimal INSERT:
 *     organization_id plus every NOT NULL column without a default, valued by
 *     type (uuid -> gen_random_uuid(), text -> 'canary', timestamptz -> now(),
 *     integer/numeric -> 0, boolean -> false, jsonb -> '{}', date ->
 *     current_date, enums -> first pg_enum label, etc.), refined by column-name
 *     hints (currency, e-mail, hashes, key prefixes) and by foreign keys
 *     (a FK column reuses the canary row of the referenced table through a
 *     subselect scoped to the same organization).
 *   - Tables whose CHECK constraints or composite FKs cannot be satisfied
 *     generically are handled by the small TABLE_OVERRIDES map below.
 *
 * Idempotency strategy (no marker column convention exists in the schema):
 *   1. A control table private.isolation_canary_seed_runs(table_name,
 *      organization_id, seeded_at) is created by this script if missing. A
 *      recorded pair is never re-seeded ("alreadyPresent").
 *   2. If the control row is missing but the target table already holds a row
 *      for the canary organization (e.g. seeded manually or by provisioning,
 *      as happens for profiles/subscriptions), the pair is recorded in the
 *      control table and counted as "alreadyPresent" without inserting.
 *   3. Otherwise the canary INSERT and the control-row INSERT run in one
 *      transaction, so a failed seed never leaves a stale control record.
 *   Canary organizations are dedicated fixtures: any row they hold in a
 *   manifest table is considered the canary row.
 *
 * Usage:
 *   ISOLATION_TARGET_DATABASE_URL=postgres://... \
 *   ISOLATION_TENANT_A_ORGANIZATION_ID=uuid \
 *   ISOLATION_TENANT_B_ORGANIZATION_ID=uuid \
 *   npx tsx scripts/seed-isolation-canaries.ts
 *
 * DATABASE_URL is accepted as fallback for ISOLATION_TARGET_DATABASE_URL.
 * Prints a JSON summary {seeded, alreadyPresent, skipped, failures}; exits 1
 * when any required table could not be seeded.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const safeName = /^[a-z][a-z0-9_]{1,62}$/u;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export const TABLES_MANIFEST_PATH = "config/tenant-isolation-tables.json";

export interface QueryResult {
  rows: Array<Record<string, unknown>>;
  rowCount?: number | null;
}

export interface PgQueryable {
  query(text: string, params?: unknown[]): Promise<QueryResult>;
}

export interface ColumnInfo {
  tableName: string;
  columnName: string;
  dataType: string;
  udtSchema: string;
  udtName: string;
  isNullable: boolean;
  columnDefault: string | null;
  isIdentity: boolean;
  isGenerated: boolean;
}

export interface ForeignKeyInfo {
  tableName: string;
  columnName: string;
  referencedSchema: string;
  referencedTable: string;
  referencedColumn: string;
}

export interface SeedContext {
  organizationId: string;
  organizationCurrency: string;
  organizationCountryCode: string;
}

interface ValueExpression {
  sql: string;
  params: unknown[];
}

class StatementBuilder {
  readonly params: unknown[] = [];
  param(value: unknown) {
    this.params.push(value);
    return `$${this.params.length}`;
  }
}

type OverrideValue = (
  builder: StatementBuilder,
  context: SeedContext,
  organizationParam: () => string,
) => ValueExpression;

function raw(expression: string): OverrideValue {
  return () => ({ sql: expression, params: [] });
}

function literal(value: unknown): OverrideValue {
  return (builder) => ({ sql: builder.param(value), params: [] });
}

/**
 * Tables that cannot be seeded by type- and FK-driven defaults alone.
 * Each entry replaces the generated value for one column; everything else in
 * the table stays generic. Keys MUST stay a subset of the manifest in
 * config/tenant-isolation-tables.json (asserted by the unit test).
 */
export const TABLE_OVERRIDES: Record<string, Record<string, OverrideValue>> = {
  // profiles.id is both PK and FK to auth.users: it needs an auth user that
  // does not own a profile yet. Normally provisioning already created the
  // canary admin profile, so the existing-row check short-circuits this.
  profiles: {
    id: raw(
      `(select u.id from auth.users u
        where not exists (select 1 from public.profiles p where p.id = u.id)
        order by u.created_at limit 1)`,
    ),
  },
  // Composite FK (country_code, provider_key) -> country_packs(country_code,
  // tax_provider): the provider must belong to the organization's country, so
  // a generic per-column subselect could pick an inconsistent pair.
  tax_connections: {
    provider_key: (_builder, _context, organizationParam) => ({
      sql: `(select cp.tax_provider from public.country_packs cp
        join public.organizations o on o.country_code = cp.country_code
        where o.id = ${organizationParam()} limit 1)`,
      params: [],
    }),
    country_code: (builder, context) => ({
      sql: builder.param(context.organizationCountryCode),
      params: [],
    }),
  },
  // collection_rules trigger require_approved_rule_template only fires for
  // whatsapp rules; seed an email rule to avoid needing template_name
  // (nullable, so the generic INSERT omits it and the trigger can't match).
  collection_rules: { channel: literal("email") },
  // message_events trigger require_approved_message_template only fires for
  // outbound messages; the generic enum default picks the first label
  // ('outbound'), so seed an inbound event instead.
  message_events: { direction: literal("inbound") },
  // phone_number_id has a table-wide UNIQUE constraint: the generic 'canary'
  // text collides between the two canary organizations.
  whatsapp_connections: {
    phone_number_id: (builder, context) => ({
      sql: builder.param(
        canaryToken("whatsapp_connections", "phone_number_id", context.organizationId).slice(0, 15),
      ),
      params: [],
    }),
  },
  // NOT NULL text columns constrained by `check (... in (...))` where the
  // generic 'canary' value is not a valid label.
  organization_invitations: { role: literal("admin") }, // 'owner' forbidden
  message_templates: { status: literal("pending") },
  activation_events_daily: { event_name: literal("client.created") },
  payment_reversals: { reason: literal("canary reversal reason") },
  privacy_incidents: { summary: literal("canary incident summary") },
  credit_evaluations: { decision: literal("approved") },
  privacy_requests: { request_type: literal("access") },
  secure_documents: { kind: literal("invoice") },
  contact_consent_events: { source: literal("imported") },
  bank_movements: { direction: literal("credit") },
};

/** Deterministic per-(table, column, organization) token: unique where a
 *  column has a table-wide UNIQUE constraint (token_hash, session_hash,
 *  key_prefix) and format-compatible with `^[0-9a-f]{64}$` hash checks. */
export function canaryToken(table: string, column: string, organizationId: string) {
  return createHash("sha256")
    .update(`isolation-canary:${table}:${column}:${organizationId}`)
    .digest("hex");
}

type NameHint = (
  builder: StatementBuilder,
  context: SeedContext,
  column: ColumnInfo,
) => ValueExpression | undefined;

function paramHint(value: (context: SeedContext, column: ColumnInfo) => unknown): NameHint {
  return (builder, context, column) => ({
    sql: builder.param(value(context, column)),
    params: [],
  });
}

const EXACT_NAME_HINTS: Record<string, NameHint> = {
  currency: paramHint((context) => context.organizationCurrency),
  credit_currency: paramHint((context) => context.organizationCurrency),
  email: paramHint(() => "canary@example.invalid"),
  contact_email: paramHint(() => "canary@example.invalid"),
  provider_key: paramHint(() => "bank-canary-v1"),
  language: paramHint(() => "es"),
  template_language: paramHint(() => "es"),
  environment: paramHint(() => "sandbox"),
  channel: paramHint(() => "whatsapp"),
  file_name: paramHint(() => "canary.csv"),
  number: paramHint(() => "CANARY-1"),
  key_prefix: (builder, context, column) => ({
    sql: builder.param(
      `cc_live_${canaryToken(column.tableName, column.columnName, context.organizationId).slice(0, 12)}`,
    ),
    params: [],
  }),
  expires_at: () => ({ sql: "now() + interval '30 days'", params: [] }),
};

function nameHint(column: ColumnInfo): NameHint | undefined {
  const exact = EXACT_NAME_HINTS[column.columnName];
  if (exact) return exact;
  if (column.columnName.endsWith("_hash")) {
    return (builder, context) => ({
      sql: builder.param(
        canaryToken(column.tableName, column.columnName, context.organizationId),
      ),
      params: [],
    });
  }
  if (
    column.columnName.includes("amount") &&
    ["smallint", "integer", "bigint", "numeric", "real", "double precision"].includes(
      column.dataType,
    )
  ) {
    return paramHint(() => 1); // most amount columns check `... > 0`
  }
  return undefined;
}

const ENUM_LABEL_SELECT = `(select e.enumlabel
  from pg_catalog.pg_enum e
  join pg_catalog.pg_type t on t.oid = e.enumtypid
  where t.typname = $TYPE
  order by e.enumsortorder
  limit 1)`;

function quoted(schema: string, name: string) {
  if (!safeName.test(schema) || !safeName.test(name)) {
    throw new Error(`Unsafe identifier ${schema}.${name}.`);
  }
  return `"${schema}"."${name}"`;
}

function typeDefault(
  builder: StatementBuilder,
  column: ColumnInfo,
): ValueExpression {
  switch (column.dataType) {
    case "uuid":
      return { sql: "gen_random_uuid()", params: [] };
    case "boolean":
      return { sql: builder.param(false), params: [] };
    case "smallint":
    case "integer":
    case "bigint":
    case "numeric":
    case "real":
    case "double precision":
      return { sql: builder.param(0), params: [] };
    case "json":
    case "jsonb":
      return { sql: `'{}'::${quoted(column.udtSchema, column.udtName)}`, params: [] };
    case "date":
      return { sql: "current_date", params: [] };
    case "timestamp without time zone":
    case "timestamp with time zone":
      return { sql: "now()", params: [] };
    case "text":
    case "character varying":
    case "character":
    case "name":
      return { sql: builder.param("canary"), params: [] };
    case "USER-DEFINED": {
      const typeParam = builder.param(column.udtName);
      return {
        sql: `${ENUM_LABEL_SELECT.replace("$TYPE", typeParam)}::${quoted(
          column.udtSchema,
          column.udtName,
        )}`,
        params: [],
      };
    }
    case "ARRAY": {
      const element = column.udtName.replace(/^_/u, "");
      const typeParam = builder.param(element);
      return {
        sql: `array${ENUM_LABEL_SELECT.replace("$TYPE", typeParam)}::${quoted(
          column.udtSchema,
          element,
        )}[]`,
        params: [],
      };
    }
    default:
      throw new Error(
        `No generic canary value for ${column.tableName}.${column.columnName} of type ${column.dataType}; add an entry to TABLE_OVERRIDES.`,
      );
  }
}

function foreignKeyValue(
  builder: StatementBuilder,
  column: ColumnInfo,
  fk: ForeignKeyInfo,
  organizationParam: () => string,
  listedTables: Map<string, ColumnInfo[]>,
): ValueExpression {
  if (!safeName.test(fk.referencedSchema) || !safeName.test(fk.referencedTable) || !safeName.test(fk.referencedColumn)) {
    throw new Error(`Unsafe referenced identifier for ${column.tableName}.${column.columnName}.`);
  }
  const target = quoted(fk.referencedSchema, fk.referencedTable);
  const refColumn = `"${fk.referencedColumn}"`;
  if (fk.referencedTable === "organizations") {
    // Coupled composite FKs such as (organization_id, currency) ->
    // organizations(id, currency) must use OUR organization's row.
    return {
      sql: `(select ${refColumn} from ${target} where "id" = ${organizationParam()})`,
      params: [],
    };
  }
  const referencedColumns = listedTables.get(fk.referencedTable);
  if (referencedColumns?.some((candidate) => candidate.columnName === "organization_id")) {
    // Reuse the canary row already seeded in the referenced manifest table
    // for the same organization (tables are seeded parents-first).
    return {
      sql: `(select ${refColumn} from ${target} where "organization_id" = ${organizationParam()} limit 1)`,
      params: [],
    };
  }
  return { sql: `(select ${refColumn} from ${target} limit 1)`, params: [] };
}

function valueFor(
  builder: StatementBuilder,
  column: ColumnInfo,
  context: SeedContext,
  foreignKeys: ForeignKeyInfo[],
  listedTables: Map<string, ColumnInfo[]>,
): ValueExpression {
  // Lazily allocates the next $n placeholder so unused parameters are never
  // bound (node-pg rejects statements with surplus parameters).
  let allocated: string | undefined;
  const organizationParam = () =>
    (allocated ??= builder.param(context.organizationId));
  if (column.columnName === "organization_id") {
    return { sql: organizationParam(), params: [] };
  }
  const override = TABLE_OVERRIDES[column.tableName]?.[column.columnName];
  if (override) {
    return override(builder, context, organizationParam);
  }
  const fk = foreignKeys.find(
    (candidate) =>
      candidate.tableName === column.tableName &&
      candidate.columnName === column.columnName,
  );
  if (fk) {
    return foreignKeyValue(builder, column, fk, organizationParam, listedTables);
  }
  const hint = nameHint(column);
  if (hint) {
    return hint(builder, context, column) ?? typeDefault(builder, column);
  }
  return typeDefault(builder, column);
}

/** Columns the canary INSERT must provide: organization_id plus every
 *  NOT NULL column with neither default nor generated/identity value. */
export function seedableColumns(columns: ColumnInfo[]) {
  return columns.filter(
    (column) =>
      column.columnName === "organization_id" ||
      (!column.isNullable &&
        column.columnDefault === null &&
        !column.isIdentity &&
        !column.isGenerated),
  );
}

export interface InsertStatement {
  text: string;
  params: unknown[];
}

export function buildInsertStatement(input: {
  table: string;
  columns: ColumnInfo[];
  foreignKeys: ForeignKeyInfo[];
  listedTables: Map<string, ColumnInfo[]>;
  context: SeedContext;
}): InsertStatement {
  const { table, columns, foreignKeys, listedTables, context } = input;
  if (!safeName.test(table)) throw new Error(`Unsafe table name ${table}.`);
  if (!columns.some((column) => column.columnName === "organization_id")) {
    throw new Error(`${table} lacks an organization_id column; cannot seed a canary row.`);
  }
  const builder = new StatementBuilder();
  const target = seedableColumns(columns);
  const values = target.map((column) =>
    valueFor(builder, column, context, foreignKeys, listedTables),
  );
  const columnList = target.map((column) => `"${column.columnName}"`).join(", ");
  const text = `insert into "public"."${table}" (${columnList}) values (${values
    .map((value) => value.sql)
    .join(", ")})`;
  return { text, params: builder.params };
}

/** Parents-first ordering derived from foreign keys between manifest tables,
 *  so FK subselects find the referenced canary row. Cycle-safe. */
export function orderTablesByDependencies(
  tables: string[],
  foreignKeys: ForeignKeyInfo[],
) {
  const manifest = new Set(tables);
  const dependencies = new Map<string, Set<string>>();
  for (const table of tables) dependencies.set(table, new Set());
  for (const fk of foreignKeys) {
    if (
      manifest.has(fk.tableName) &&
      manifest.has(fk.referencedTable) &&
      fk.tableName !== fk.referencedTable
    ) {
      dependencies.get(fk.tableName)?.add(fk.referencedTable);
    }
  }
  const ordered: string[] = [];
  const visiting = new Set<string>();
  const done = new Set<string>();
  const visit = (table: string) => {
    if (done.has(table) || visiting.has(table)) return;
    visiting.add(table);
    for (const parent of [...(dependencies.get(table) ?? [])].sort()) {
      visit(parent);
    }
    visiting.delete(table);
    done.add(table);
    ordered.push(table);
  };
  for (const table of [...tables].sort()) visit(table);
  return ordered;
}

export interface SeedFailure {
  table: string;
  organizationId: string;
  error: string;
}

export interface SeedSummary {
  seeded: number;
  alreadyPresent: number;
  skipped: number;
  failures: SeedFailure[];
}

const CONTROL_TABLE_STATEMENTS = [
  `create schema if not exists private`,
  `create table if not exists private.isolation_canary_seed_runs (
    table_name text not null,
    organization_id uuid not null,
    seeded_at timestamptz not null default now(),
    primary key (table_name, organization_id)
  )`,
];

const CONTROL_TABLE_GRANTS = [
  `revoke all on private.isolation_canary_seed_runs from public`,
  `revoke all on private.isolation_canary_seed_runs from anon`,
  `revoke all on private.isolation_canary_seed_runs from authenticated`,
];

const COLUMNS_QUERY = `select table_name, column_name, data_type, udt_schema, udt_name,
    is_nullable, column_default, is_identity, is_generated
  from information_schema.columns
  where table_schema = 'public' and table_name = any($1)
  order by table_name, ordinal_position`;

const FOREIGN_KEYS_QUERY = `select kcu.table_name, kcu.column_name,
    ref_kcu.table_schema as referenced_schema,
    ref_kcu.table_name as referenced_table,
    ref_kcu.column_name as referenced_column
  from information_schema.table_constraints tc
  join information_schema.key_column_usage kcu
    on tc.constraint_schema = kcu.constraint_schema
   and tc.constraint_name = kcu.constraint_name
   and kcu.table_schema = 'public'
  join information_schema.referential_constraints rc
    on tc.constraint_schema = rc.constraint_schema
   and tc.constraint_name = rc.constraint_name
  join information_schema.key_column_usage ref_kcu
    on rc.unique_constraint_schema = ref_kcu.constraint_schema
   and rc.unique_constraint_name = ref_kcu.constraint_name
   and ref_kcu.ordinal_position = kcu.position_in_unique_constraint
  where tc.constraint_type = 'FOREIGN KEY'
    and tc.table_schema = 'public'
    and tc.table_name = any($1)`;

function toColumnInfo(row: Record<string, unknown>): ColumnInfo {
  return {
    tableName: String(row.table_name),
    columnName: String(row.column_name),
    dataType: String(row.data_type),
    udtSchema: String(row.udt_schema),
    udtName: String(row.udt_name),
    isNullable: row.is_nullable === "YES",
    columnDefault: row.column_default === null ? null : String(row.column_default),
    isIdentity: row.is_identity === "YES",
    isGenerated: row.is_generated === "ALWAYS" || row.is_generated === "STORED",
  };
}

function toForeignKeyInfo(row: Record<string, unknown>): ForeignKeyInfo {
  return {
    tableName: String(row.table_name),
    columnName: String(row.column_name),
    referencedSchema: String(row.referenced_schema),
    referencedTable: String(row.referenced_table),
    referencedColumn: String(row.referenced_column),
  };
}

export function loadTablesManifest(path: string = TABLES_MANIFEST_PATH): string[] {
  const parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;
  if (
    !Array.isArray(parsed) ||
    parsed.length === 0 ||
    parsed.some((table) => typeof table !== "string" || !safeName.test(table)) ||
    new Set(parsed).size !== parsed.length
  ) {
    throw new Error(`${path} must be a non-empty unique safe-name list.`);
  }
  return parsed as string[];
}

async function ensureControlTable(client: PgQueryable) {
  for (const statement of CONTROL_TABLE_STATEMENTS) await client.query(statement);
  for (const statement of CONTROL_TABLE_GRANTS) {
    try {
      await client.query(statement);
    } catch {
      // anon/authenticated only exist on Supabase; plain Postgres ignores this.
    }
  }
}

const CONTROL_ROW_INSERT = `insert into private.isolation_canary_seed_runs (table_name, organization_id)
             values ($1, $2) on conflict do nothing`;

/** Seeds one (table, organization) pair. Returns the outcome; throws when the
 *  canary row cannot be inserted. */
async function seedPair(
  client: PgQueryable,
  input: {
    table: string;
    columns: ColumnInfo[];
    foreignKeys: ForeignKeyInfo[];
    listedTables: Map<string, ColumnInfo[]>;
    context: SeedContext;
  },
): Promise<"seeded" | "alreadyPresent"> {
  const { table, columns, foreignKeys, listedTables, context } = input;
  const organizationId = context.organizationId;
  const recorded = await client.query(
    `select 1 from private.isolation_canary_seed_runs
     where table_name = $1 and organization_id = $2`,
    [table, organizationId],
  );
  if (recorded.rows.length > 0) return "alreadyPresent";
  const existing = await client.query(
    `select 1 from "public"."${table}" where "organization_id" = $1 limit 1`,
    [organizationId],
  );
  if (existing.rows.length > 0) {
    await client.query(CONTROL_ROW_INSERT, [table, organizationId]);
    return "alreadyPresent";
  }
  const statement = buildInsertStatement({
    table,
    columns,
    foreignKeys,
    listedTables,
    context,
  });
  await client.query("begin");
  try {
    await client.query(statement.text, statement.params);
    await client.query(CONTROL_ROW_INSERT, [table, organizationId]);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
  return "seeded";
}

export async function seedIsolationCanaries(
  client: PgQueryable,
  options: {
    tables: string[];
    organizationIds: string[];
    skipTables?: string[];
  },
): Promise<SeedSummary> {
  const summary: SeedSummary = {
    seeded: 0,
    alreadyPresent: 0,
    skipped: 0,
    failures: [],
  };
  const { tables, organizationIds } = options;
  const skip = new Set(options.skipTables ?? []);
  for (const table of tables) {
    if (!safeName.test(table)) throw new Error(`Unsafe table name ${table}.`);
  }
  for (const organizationId of organizationIds) {
    if (!uuidPattern.test(organizationId)) {
      throw new Error(`${organizationId} is not a valid canary organization UUID.`);
    }
  }

  await ensureControlTable(client);

  const columnsResult = await client.query(COLUMNS_QUERY, [tables]);
  const listedTables = new Map<string, ColumnInfo[]>();
  for (const row of columnsResult.rows) {
    const column = toColumnInfo(row);
    const bucket = listedTables.get(column.tableName) ?? [];
    bucket.push(column);
    listedTables.set(column.tableName, bucket);
  }
  const foreignKeys = (
    await client.query(FOREIGN_KEYS_QUERY, [tables])
  ).rows.map(toForeignKeyInfo);
  const orderedTables = orderTablesByDependencies(tables, foreignKeys);

  for (const organizationId of organizationIds) {
    const organization = await client.query(
      `select id, currency, country_code from public.organizations where id = $1`,
      [organizationId],
    );
    const organizationRow = organization.rows[0];
    const context: SeedContext = {
      organizationId,
      organizationCurrency: String(organizationRow?.currency ?? ""),
      organizationCountryCode: String(organizationRow?.country_code ?? ""),
    };
    const organizationMissing = !organizationRow || !context.organizationCurrency;

    for (const table of orderedTables) {
      if (skip.has(table)) {
        summary.skipped += 1;
        continue;
      }
      if (organizationMissing) {
        summary.failures.push({
          table,
          organizationId,
          error: `Canary organization ${organizationId} is missing from public.organizations (or has no currency); provision it before seeding.`,
        });
        continue;
      }
      const columns = listedTables.get(table);
      if (!columns || columns.length === 0) {
        summary.failures.push({
          table,
          organizationId,
          error: `${table} does not exist in schema public; update ${TABLES_MANIFEST_PATH}.`,
        });
        continue;
      }
      try {
        const outcome = await seedPair(client, {
          table,
          columns,
          foreignKeys,
          listedTables,
          context,
        });
        summary[outcome] += 1;
      } catch (error) {
        summary.failures.push({
          table,
          organizationId,
          error: `${error instanceof Error ? error.message : String(error)} If ${table} cannot be seeded generically, add an entry to TABLE_OVERRIDES in scripts/seed-isolation-canaries.ts.`,
        });
      }
    }
  }
  return summary;
}

const USAGE = `Usage: npx tsx scripts/seed-isolation-canaries.ts

Seeds one idempotent canary row per (table, canary organization) for every
table listed in ${TABLES_MANIFEST_PATH}.

Environment:
  ISOLATION_TARGET_DATABASE_URL   Target Postgres URL (fallback: DATABASE_URL).
  DATABASE_URL                    Used when ISOLATION_TARGET_DATABASE_URL is unset.
  ISOLATION_TENANT_A_ORGANIZATION_ID  First canary organization UUID (required).
  ISOLATION_TENANT_B_ORGANIZATION_ID  Second canary organization UUID (required).
  ISOLATION_CANARY_SKIP_TABLES    Optional comma-separated tables to skip.

Prints {"seeded":n,"alreadyPresent":n,"skipped":n,"failures":[...]} and exits 1
when any required table could not be seeded.`;

function requiredEnvironment(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

async function main() {
  if (process.argv.slice(2).some((arg) => arg === "--help" || arg === "-h")) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  const databaseUrl =
    process.env.ISOLATION_TARGET_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("ISOLATION_TARGET_DATABASE_URL or DATABASE_URL is required.");
  }
  const organizationIds = [
    requiredEnvironment("ISOLATION_TENANT_A_ORGANIZATION_ID"),
    requiredEnvironment("ISOLATION_TENANT_B_ORGANIZATION_ID"),
  ];
  if (organizationIds[0] === organizationIds[1]) {
    throw new Error("The two canary organizations must be different.");
  }
  const skipTables = (process.env.ISOLATION_CANARY_SKIP_TABLES ?? "")
    .split(",")
    .map((table) => table.trim())
    .filter(Boolean);
  const tables = loadTablesManifest();
  const { default: pg } = await import("pg");
  const client = new pg.Client({
    connectionString: databaseUrl,
    application_name: "cobraclaro-isolation-canary-seeder",
  });
  await client.connect();
  let summary: SeedSummary;
  try {
    summary = await seedIsolationCanaries(client, {
      tables,
      organizationIds,
      skipTables,
    });
  } finally {
    await client.end();
  }
  process.stdout.write(`${JSON.stringify(summary)}\n`);
  if (summary.failures.length > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  });
}
