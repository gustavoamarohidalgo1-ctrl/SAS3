// Genera docs/DATA_MODEL.md: inventario legible del modelo de datos con
// tablas agrupadas por área de dominio, columnas y conteo de políticas RLS.
// La fuente de verdad sigue siendo supabase/migrations/ aplicada en orden
// lexicográfico; este documento se regenera, no se edita. El parser es
// deliberadamente simple (regex sobre DDL): es un generador de documentación,
// no un linter del esquema.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

type Column = { name: string; type: string };
type Table = {
  schema: string;
  name: string;
  columns: Column[];
  rlsEnabled: boolean;
  policies: number;
};
type Domain = { id: string; title: string; keywords: string[] };

const domains: Domain[] = [
  {
    id: "banking-tax",
    title: "Banca e integraciones tributarias",
    keywords: ["bank_", "tax_"],
  },
  {
    id: "subscriptions",
    title: "Suscripciones y planes",
    keywords: ["subscription"],
  },
  {
    id: "messaging",
    title: "Mensajería y consentimiento",
    keywords: ["whatsapp", "message_", "consent"],
  },
  {
    id: "tenancy",
    title: "Tenencia e identidad",
    keywords: ["country_pack", "profiles", "invitation", "organizations"],
  },
  {
    id: "commercial",
    title: "Operación comercial",
    keywords: ["sales_order", "strategic_"],
  },
  {
    id: "platform",
    title: "Plataforma y evidencia operativa",
    keywords: [
      "outbox",
      "idempotency",
      "audit_event",
      "feature_flag",
      "retention",
      "api_client",
      "api_request",
      "api_slo",
      "telemetry",
      "web_vital",
      "event_metric",
      "activation_",
      "privacy_",
      "portal_",
      "secure_document",
      "dr_drill",
      "infrastructure",
      "release_evidence",
      "tenant_isolation",
      "deployment_identity",
      "provisioning",
      "regional_",
      "workspace_notification",
      "provider_credential",
    ],
  },
  {
    id: "receivables",
    title: "Cartera, clientes y cobranza",
    keywords: [
      "client",
      "invoice",
      "payment",
      "credit_",
      "collection_",
      "portfolio_import",
      "automation_run",
      "dispute",
    ],
  },
];

const fallbackDomain = "platform";

const columnConstraint =
  /\s+(?:not\s+null|null|default|check|references|unique|primary\s+key|collate|constraint|generated)\b/i;
const tableConstraint =
  /^(primary|foreign|unique|check|constraint|exclude|like|references)\b/i;

function listMigrationFiles(migrationsDir: string) {
  const files = readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  if (files.length === 0) {
    throw new Error("No existen migraciones en supabase/migrations/.");
  }
  const manifest = JSON.parse(
    readFileSync(join(migrationsDir, "manifest.json"), "utf8"),
  ) as { baseline: { file: string } };
  if (files[0] !== manifest.baseline.file) {
    throw new Error(
      `La primera migración (${files[0]}) no coincide con la baseline del manifest (${manifest.baseline.file}).`,
    );
  }
  return files;
}

function splitTableEntries(body: string) {
  const entries: string[] = [];
  let start = 0; let depth = 0; let singleQuoted = false; let doubleQuoted = false;
  for (let index = 0; index < body.length; index += 1) {
    const character = body[index]; const next = body[index + 1];
    if (singleQuoted) {
      if (character === "'" && next === "'") { index += 1; continue; }
      if (character === "'") singleQuoted = false;
      continue;
    }
    if (doubleQuoted) { if (character === '"') doubleQuoted = false; continue; }
    if (character === "'") { singleQuoted = true; continue; }
    if (character === '"') { doubleQuoted = true; continue; }
    if (character === "(") depth += 1;
    else if (character === ")") depth = Math.max(0, depth - 1);
    else if (character === "," && depth === 0) {
      entries.push(body.slice(start, index)); start = index + 1;
    }
  }
  entries.push(body.slice(start));
  return entries;
}

function parseColumns(body: string): Column[] {
  return splitTableEntries(body).flatMap((entry) => {
    const line = entry.replace(/--[^\n]*/g, " ").trim();
    if (!line || tableConstraint.test(line)) return [];
    const match = /^([a-z_0-9]+)\s+([\s\S]+)$/i.exec(line);
    if (!match) return [];
    return [{ name: match[1], type: match[2].split(columnConstraint)[0].trim() }];
  });
}

export function parseDataModel(migrationsDir: string) {
  const files = listMigrationFiles(migrationsDir);
  const tables = new Map<string, Table>();
  const policyCounts = new Map<string, number>();

  for (const file of files) {
    const sql = readFileSync(join(migrationsDir, file), "utf8");

    const tablePattern =
      /create table (?:if not exists )?(public|private)\.([a-z_0-9]+)\s*\(([\s\S]*?)^\);/gim;
    for (const match of sql.matchAll(tablePattern)) {
      const key = `${match[1]}.${match[2]}`;
      if (!tables.has(key)) {
        tables.set(key, {
          schema: match[1],
          name: match[2],
          columns: parseColumns(match[3]),
          rlsEnabled: false,
          policies: 0,
        });
      }
    }

    const rlsPattern =
      /alter table (public|private)\.([a-z_0-9]+) enable row level security/gi;
    for (const match of sql.matchAll(rlsPattern)) {
      const table = tables.get(`${match[1]}.${match[2]}`);
      if (table) table.rlsEnabled = true;
    }

    const policyPattern =
      /create policy\s+(?:"[^"]+"|[a-z_0-9]+)\s+on\s+(public|private)\.([a-z_0-9]+)/gi;
    for (const match of sql.matchAll(policyPattern)) {
      const key = `${match[1]}.${match[2]}`;
      policyCounts.set(key, (policyCounts.get(key) ?? 0) + 1);
    }
  }

  for (const [key, count] of policyCounts) {
    const table = tables.get(key);
    if (table) table.policies = count;
  }

  return {
    migrations: files.length,
    tables: [...tables.values()].sort((a, b) =>
      `${a.schema}.${a.name}`.localeCompare(`${b.schema}.${b.name}`),
    ),
  };
}

function domainFor(tableName: string): Domain {
  for (const domain of domains) {
    if (domain.keywords.some((keyword) => tableName.includes(keyword))) {
      return domain;
    }
  }
  return domains.find((domain) => domain.id === fallbackDomain) as Domain;
}

export function renderDataModelDocs(model: ReturnType<typeof parseDataModel>) {
  const grouped = new Map<string, Table[]>();
  for (const table of model.tables) {
    const domain = domainFor(table.name);
    grouped.set(domain.id, [...(grouped.get(domain.id) ?? []), table]);
  }

  const totalPolicies = model.tables.reduce((sum, table) => sum + table.policies, 0);
  const publicCount = model.tables.filter((table) => table.schema === "public").length;
  const privateCount = model.tables.length - publicCount;

  const lines: string[] = [
    "# Modelo de datos",
    "",
    "<!-- GENERADO — no editar. Regenerar con: npm run generate:data-model -->",
    "",
    "Fuente de verdad: `supabase/migrations/` aplicada en orden lexicográfico",
    `(${model.migrations} migraciones; baseline verificada contra \`manifest.json\`).`,
    "La agrupación por área es heurística a partir del nombre de la tabla; ante",
    "una duda, la migración que crea la tabla es la referencia autoritativa.",
    "",
    `Resumen: ${model.tables.length} tablas (${publicCount} públicas,`,
    `${privateCount} privadas) y ${totalPolicies} políticas RLS.`,
    "",
    "| Área | Tablas | Políticas RLS |",
    "| --- | ---: | ---: |",
  ];

  for (const domain of domains) {
    const tables = grouped.get(domain.id) ?? [];
    if (tables.length === 0) continue;
    const policies = tables.reduce((sum, table) => sum + table.policies, 0);
    lines.push(`| ${domain.title} | ${tables.length} | ${policies} |`);
  }

  for (const domain of domains) {
    const tables = grouped.get(domain.id) ?? [];
    if (tables.length === 0) continue;
    lines.push("", `## ${domain.title}`, "");
    for (const table of tables) {
      lines.push(
        `### \`${table.schema}.${table.name}\``,
        "",
        table.rlsEnabled
          ? `RLS habilitada · ${table.policies} ${table.policies === 1 ? "política" : "políticas"}`
          : "RLS no habilitada",
        "",
        "| Columna | Tipo |",
        "| --- | --- |",
      );
      for (const column of table.columns) {
        lines.push(`| \`${column.name}\` | \`${column.type}\` |`);
      }
      lines.push("");
    }
  }

  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}

export function generateDataModelDocs(migrationsDir: string, outputPath: string) {
  const model = parseDataModel(migrationsDir);
  const markdown = renderDataModelDocs(model);
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, markdown);
  return {
    migrations: model.migrations,
    tables: model.tables.length,
    policies: model.tables.reduce((sum, table) => sum + table.policies, 0),
  };
}

const invokedPath = process.argv[1]
  ? pathToFileURL(process.argv[1]).href
  : undefined;
if (import.meta.url === invokedPath) {
  const result = generateDataModelDocs(
    join(process.cwd(), "supabase", "migrations"),
    join(process.cwd(), "docs", "DATA_MODEL.md"),
  );
  console.log(
    JSON.stringify({ status: "generated", output: "docs/DATA_MODEL.md", ...result }),
  );
}
