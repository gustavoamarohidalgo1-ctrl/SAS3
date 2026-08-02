import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  TABLE_OVERRIDES,
  TABLES_MANIFEST_PATH,
  buildInsertStatement,
  canaryToken,
  loadTablesManifest,
  orderTablesByDependencies,
  seedIsolationCanaries,
  type ColumnInfo,
  type ForeignKeyInfo,
  type QueryResult,
} from "./seed-isolation-canaries";

const organizationA = "10000000-0000-4000-8000-000000000001";
const organizationB = "20000000-0000-4000-8000-000000000002";

function column(
  partial: Partial<ColumnInfo> &
    Pick<ColumnInfo, "tableName" | "columnName" | "dataType">,
): ColumnInfo {
  return {
    udtSchema: "pg_catalog",
    udtName: partial.dataType,
    isNullable: false,
    columnDefault: null,
    isIdentity: false,
    isGenerated: false,
    ...partial,
  };
}

function organizationIdColumn(table: string): ColumnInfo {
  return column({ tableName: table, columnName: "organization_id", dataType: "uuid" });
}

function columnRow(info: ColumnInfo) {
  return {
    table_name: info.tableName,
    column_name: info.columnName,
    data_type: info.dataType,
    udt_schema: info.udtSchema,
    udt_name: info.udtName,
    is_nullable: info.isNullable ? "YES" : "NO",
    column_default: info.columnDefault,
    is_identity: info.isIdentity ? "YES" : "NO",
    is_generated: info.isGenerated ? "ALWAYS" : "NEVER",
  };
}

interface MockDatabase {
  columns: ColumnInfo[];
  foreignKeys?: ForeignKeyInfo[];
  controlRows?: Array<[string, string]>;
  existingRows?: Array<[string, string]>;
  failingInserts?: string[];
  organizations?: Record<string, { currency: string; country_code: string }>;
}

class MockClient {
  readonly queries: Array<{ text: string; params: unknown[] }> = [];

  constructor(private readonly database: MockDatabase) {}

  async query(text: string, params: unknown[] = []): Promise<QueryResult> {
    this.queries.push({ text, params });
    if (text.includes("information_schema.columns")) {
      return { rows: this.database.columns.map(columnRow), rowCount: this.database.columns.length };
    }
    if (text.includes("referential_constraints")) {
      const rows = (this.database.foreignKeys ?? []).map((fk) => ({
        table_name: fk.tableName,
        column_name: fk.columnName,
        referenced_schema: fk.referencedSchema,
        referenced_table: fk.referencedTable,
        referenced_column: fk.referencedColumn,
      }));
      return { rows, rowCount: rows.length };
    }
    if (text.startsWith("select id, currency, country_code from public.organizations")) {
      const organization = this.database.organizations?.[String(params[0])];
      return { rows: organization ? [{ id: params[0], ...organization }] : [], rowCount: organization ? 1 : 0 };
    }
    if (text.includes("isolation_canary_seed_runs") && text.trimStart().startsWith("select")) {
      const present = (this.database.controlRows ?? []).some(
        ([table, organization]) => table === params[0] && organization === params[1],
      );
      return { rows: present ? [{ "?column?": 1 }] : [], rowCount: present ? 1 : 0 };
    }
    const existingMatch = text.match(/^select 1 from "public"\."([^"]+)"/u);
    if (existingMatch) {
      const present = (this.database.existingRows ?? []).some(
        ([table, organization]) => table === existingMatch[1] && organization === params[0],
      );
      return { rows: present ? [{ "?column?": 1 }] : [], rowCount: present ? 1 : 0 };
    }
    if (text.startsWith("insert into")) {
      const target = /"public"\."([^"]+)"/u.exec(text)?.[1];
      if (target && this.database.failingInserts?.includes(target)) {
        throw new Error(`new row for relation "${target}" violates check constraint`);
      }
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  }

  canaryInserts() {
    return this.queries.filter((query) => query.text.startsWith('insert into "public".'));
  }
}

describe("buildInsertStatement", () => {
  const context = {
    organizationId: organizationA,
    organizationCurrency: "CLP",
    organizationCountryCode: "CL",
  };

  it("generates a value per column type for NOT NULL columns without default", () => {
    const statement = buildInsertStatement({
      table: "widgets",
      columns: [
        organizationIdColumn("widgets"),
        column({ tableName: "widgets", columnName: "id", dataType: "uuid" }),
        column({ tableName: "widgets", columnName: "label", dataType: "text" }),
        column({ tableName: "widgets", columnName: "total_amount", dataType: "numeric" }),
        column({ tableName: "widgets", columnName: "quantity", dataType: "integer" }),
        column({ tableName: "widgets", columnName: "active", dataType: "boolean" }),
        column({ tableName: "widgets", columnName: "payload", dataType: "jsonb", udtName: "jsonb" }),
        column({ tableName: "widgets", columnName: "issued_on", dataType: "date" }),
        column({ tableName: "widgets", columnName: "happened_at", dataType: "timestamp with time zone" }),
        column({ tableName: "widgets", columnName: "mood", dataType: "USER-DEFINED", udtSchema: "public", udtName: "mood_enum" }),
        column({ tableName: "widgets", columnName: "moods", dataType: "ARRAY", udtSchema: "public", udtName: "_mood_enum" }),
        column({ tableName: "widgets", columnName: "created_at", dataType: "timestamp with time zone", columnDefault: "now()" }),
        column({ tableName: "widgets", columnName: "note", dataType: "text", isNullable: true }),
        column({ tableName: "widgets", columnName: "seq", dataType: "bigint", isIdentity: true }),
      ],
      foreignKeys: [],
      listedTables: new Map(),
      context,
    });
    expect(statement.text).toContain('insert into "public"."widgets"');
    expect(statement.text).toContain("gen_random_uuid()");
    expect(statement.text).toContain("current_date");
    expect(statement.text).toContain("now()");
    expect(statement.text).toContain("'{}'::\"pg_catalog\".\"jsonb\"");
    expect(statement.text).toContain("pg_catalog.pg_enum");
    expect(statement.text).toContain('::"public"."mood_enum"');
    expect(statement.text).toContain('::"public"."mood_enum"[]');
    // organization_id, label, amount hint (>0 checks), quantity, active,
    // enum type name, array element type name.
    expect(statement.params).toEqual([
      organizationA,
      "canary",
      1,
      0,
      false,
      "mood_enum",
      "mood_enum",
    ]);
    // Columns with defaults, nullable or identity are not inserted.
    expect(statement.text).not.toContain('"created_at"');
    expect(statement.text).not.toContain('"note"');
    expect(statement.text).not.toContain('"seq"');
  });

  it("reuses the referenced canary row for foreign key columns", () => {
    const statement = buildInsertStatement({
      table: "invoices",
      columns: [
        organizationIdColumn("invoices"),
        column({ tableName: "invoices", columnName: "client_id", dataType: "uuid" }),
        column({ tableName: "invoices", columnName: "currency", dataType: "text" }),
      ],
      foreignKeys: [
        {
          tableName: "invoices",
          columnName: "client_id",
          referencedSchema: "public",
          referencedTable: "clients",
          referencedColumn: "id",
        },
      ],
      listedTables: new Map([["clients", [organizationIdColumn("clients")]]]),
      context,
    });
    expect(statement.text).toContain(
      '(select "id" from "public"."clients" where "organization_id" = $2 limit 1)',
    );
    // currency falls back to the organization currency name hint.
    expect(statement.params).toEqual([organizationA, organizationA, "CLP"]);
  });

  it("scopes organizations references to the canary organization itself", () => {
    const statement = buildInsertStatement({
      table: "clients",
      columns: [
        organizationIdColumn("clients"),
        column({ tableName: "clients", columnName: "credit_currency", dataType: "text" }),
      ],
      foreignKeys: [
        {
          tableName: "clients",
          columnName: "credit_currency",
          referencedSchema: "public",
          referencedTable: "organizations",
          referencedColumn: "currency",
        },
      ],
      listedTables: new Map(),
      context,
    });
    expect(statement.text).toContain(
      '(select "currency" from "public"."organizations" where "id" = $2)',
    );
  });

  it("applies TABLE_OVERRIDES for check-constrained columns", () => {
    const statement = buildInsertStatement({
      table: "message_templates",
      columns: [
        organizationIdColumn("message_templates"),
        column({ tableName: "message_templates", columnName: "status", dataType: "text" }),
      ],
      foreignKeys: [],
      listedTables: new Map(),
      context,
    });
    expect(statement.params).toEqual([organizationA, "pending"]);
  });

  it("refuses tables without organization_id", () => {
    expect(() =>
      buildInsertStatement({
        table: "widgets",
        columns: [column({ tableName: "widgets", columnName: "id", dataType: "uuid" })],
        foreignKeys: [],
        listedTables: new Map(),
        context,
      }),
    ).toThrow(/organization_id/u);
  });
});

describe("orderTablesByDependencies", () => {
  it("orders parents before dependents", () => {
    const foreignKeys: ForeignKeyInfo[] = [
      { tableName: "payments", columnName: "invoice_id", referencedSchema: "public", referencedTable: "invoices", referencedColumn: "id" },
      { tableName: "invoices", columnName: "client_id", referencedSchema: "public", referencedTable: "clients", referencedColumn: "id" },
    ];
    const ordered = orderTablesByDependencies(["payments", "invoices", "clients"], foreignKeys);
    expect(ordered.indexOf("clients")).toBeLessThan(ordered.indexOf("invoices"));
    expect(ordered.indexOf("invoices")).toBeLessThan(ordered.indexOf("payments"));
  });
});

describe("seedIsolationCanaries", () => {
  const simpleColumns = (tables: string[]) =>
    tables.flatMap((table) => [
      organizationIdColumn(table),
      column({ tableName: table, columnName: "marker", dataType: "text" }),
    ]);
  const organizations = {
    [organizationA]: { currency: "CLP", country_code: "CL" },
    [organizationB]: { currency: "CLP", country_code: "CL" },
  };

  it("seeds a canary row and records the control row in one transaction", async () => {
    const client = new MockClient({
      columns: simpleColumns(["clients", "profiles"]),
      organizations,
    });
    const summary = await seedIsolationCanaries(client, {
      tables: ["clients", "profiles"],
      organizationIds: [organizationA],
    });
    expect(summary).toMatchObject({ seeded: 2, alreadyPresent: 0, skipped: 0, failures: [] });
    expect(client.canaryInserts()).toHaveLength(2);
    const controlInserts = client.queries.filter((query) =>
      query.text.includes("insert into private.isolation_canary_seed_runs"),
    );
    expect(controlInserts).toHaveLength(2);
    expect(client.queries.filter((query) => query.text === "begin")).toHaveLength(2);
    expect(client.queries.filter((query) => query.text === "commit")).toHaveLength(2);
  });

  it("does not re-seed when the control row already exists", async () => {
    const client = new MockClient({
      columns: simpleColumns(["clients"]),
      organizations,
      controlRows: [["clients", organizationA]],
    });
    const summary = await seedIsolationCanaries(client, {
      tables: ["clients"],
      organizationIds: [organizationA],
    });
    expect(summary).toMatchObject({ seeded: 0, alreadyPresent: 1, failures: [] });
    expect(client.canaryInserts()).toHaveLength(0);
  });

  it("backfills the control row when a canary row already exists", async () => {
    const client = new MockClient({
      columns: simpleColumns(["profiles"]),
      organizations,
      existingRows: [["profiles", organizationA]],
    });
    const summary = await seedIsolationCanaries(client, {
      tables: ["profiles"],
      organizationIds: [organizationA],
    });
    expect(summary).toMatchObject({ seeded: 0, alreadyPresent: 1, failures: [] });
    expect(client.canaryInserts()).toHaveLength(0);
    expect(
      client.queries.some((query) =>
        query.text.includes("insert into private.isolation_canary_seed_runs"),
      ),
    ).toBe(true);
  });

  it("reports a clear failure for unseedable tables and continues", async () => {
    const client = new MockClient({
      columns: simpleColumns(["clients", "broken_table"]),
      organizations,
      failingInserts: ["broken_table"],
    });
    const summary = await seedIsolationCanaries(client, {
      tables: ["clients", "broken_table"],
      organizationIds: [organizationA],
    });
    expect(summary.seeded).toBe(1);
    expect(summary.failures).toHaveLength(1);
    expect(summary.failures[0]?.table).toBe("broken_table");
    expect(summary.failures[0]?.error).toContain("violates check constraint");
    expect(summary.failures[0]?.error).toContain("TABLE_OVERRIDES");
    expect(client.queries.some((query) => query.text === "rollback")).toBe(true);
  });

  it("fails clearly when the canary organization is not provisioned", async () => {
    const client = new MockClient({
      columns: simpleColumns(["clients", "profiles"]),
      organizations: {},
    });
    const summary = await seedIsolationCanaries(client, {
      tables: ["clients", "profiles"],
      organizationIds: [organizationA],
    });
    expect(summary.seeded).toBe(0);
    expect(summary.failures).toHaveLength(2);
    expect(summary.failures[0]?.error).toContain("provision it before seeding");
    expect(client.canaryInserts()).toHaveLength(0);
  });

  it("fails for manifest tables missing from the database", async () => {
    const client = new MockClient({ columns: [], organizations });
    const summary = await seedIsolationCanaries(client, {
      tables: ["ghost_table"],
      organizationIds: [organizationA],
    });
    expect(summary.failures).toHaveLength(1);
    expect(summary.failures[0]?.error).toContain("does not exist");
  });

  it("rejects invalid canary organization ids", async () => {
    const client = new MockClient({ columns: [], organizations });
    await expect(
      seedIsolationCanaries(client, { tables: ["clients"], organizationIds: ["not-a-uuid"] }),
    ).rejects.toThrow(/UUID/u);
  });
});

describe("manifest coverage", () => {
  it("keeps TABLE_OVERRIDES a subset of the manifest", () => {
    const manifest = loadTablesManifest();
    expect(manifest.length).toBeGreaterThan(0);
    for (const table of Object.keys(TABLE_OVERRIDES)) {
      expect(manifest).toContain(table);
    }
  });

  it("seeds every manifest table from the JSON, with no hardcoded list", async () => {
    const manifest = loadTablesManifest();
    const client = new MockClient({
      columns: manifest.flatMap((table) => [
        organizationIdColumn(table),
        column({ tableName: table, columnName: "marker", dataType: "text" }),
      ]),
      organizations: {
        [organizationA]: { currency: "CLP", country_code: "CL" },
      },
    });
    const summary = await seedIsolationCanaries(client, {
      tables: manifest,
      organizationIds: [organizationA],
    });
    expect(summary.failures).toEqual([]);
    expect(summary.seeded).toBe(manifest.length);
  });

  it("does not duplicate the manifest inside the script source", () => {
    const source = readFileSync(
      new URL("./seed-isolation-canaries.ts", import.meta.url),
      "utf8",
    );
    expect(source).toContain(TABLES_MANIFEST_PATH);
    const manifest = loadTablesManifest();
    const overrideTables = new Set(Object.keys(TABLE_OVERRIDES));
    // A table that is neither an override nor the manifest would only appear
    // in the source if someone hardcoded (a stale copy of) the table list.
    for (const table of manifest) {
      if (!overrideTables.has(table)) {
        expect(source).not.toContain(`"${table}"`);
        expect(source).not.toContain(`'${table}'`);
      }
    }
  });
});

describe("canaryToken", () => {
  it("is deterministic, 64 hex chars, and organization-scoped", () => {
    const tokenA = canaryToken("payment_links", "token_hash", organizationA);
    expect(tokenA).toMatch(/^[0-9a-f]{64}$/u);
    expect(canaryToken("payment_links", "token_hash", organizationA)).toBe(tokenA);
    expect(canaryToken("payment_links", "token_hash", organizationB)).not.toBe(tokenA);
  });
});
