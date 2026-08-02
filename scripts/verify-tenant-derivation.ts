import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Gate del ADR 0061 (regla a): en migraciones nuevas está prohibido derivar
// organización o rol desde auth.uid() directamente; toda derivación de
// tenant pasa por public.current_organization_id() y
// public.current_member_role(). La única lectura adicional permitida de
// auth.uid() es la captura del actor para auditoría (current_actor_id,
// created_by, updated_by, recorded_by). Cualquier uso que no clasifique
// claramente como permitido se reporta como "requiere revisión" y falla:
// mejor un falso positivo revisable que una fuga silenciosa.
//
// Frontera de grandfathering: GRANDFATHERED_THROUGH es la migración que
// corrigió las violaciones preexistentes detectadas al estrenar este gate
// (2026-07-31, ADR 0061). Esa migración y todas las anteriores NO se
// escanean: las migraciones aplicadas son inmutables por la política del
// repo. 202607310002_rls_tenant_derivation_fix.sql corrigió las 3 prohibidas
// (202607280014:628 → public.current_organization_id(); 202607280021:113 y
// 202607280025:118 → public.current_profile_id(), función canónica nueva de
// identidad del actor) y los 2 casos en revisión de 202607280021:22,25
// (captura del actor en current_actor_id dentro del trigger de separación
// de funciones). Quedan 4 casos en revisión documentados como follow-up:
// guardias de sesión y chequeos de identidad en 202607270014, 202607280014
// y 202607280020. El gate muerde solo sobre migraciones posteriores a la
// frontera (comparación lexicográfica del nombre, que es cronológica por el
// prefijo timestamp).

// Migración que corrigió las violaciones preexistentes; ver nota superior.
export const GRANDFATHERED_THROUGH = "202607310002_rls_tenant_derivation_fix.sql";

export type MigrationSource = { name: string; content: string };

export type AuthUidClassification = "allowed" | "prohibited" | "review";

export type AuthUidUsage = {
  file: string;
  line: number;
  classification: AuthUidClassification;
  reason: string;
  snippet: string;
};

export type TenantDerivationReport = {
  grandfatheredThrough: string;
  scanned: string[];
  usages: AuthUidUsage[];
  allowed: AuthUidUsage[];
  prohibited: AuthUidUsage[];
  review: AuthUidUsage[];
  failures: string[];
};

type Region = {
  kind: "function" | "policy" | "block";
  name: string;
  start: number;
  end: number;
  securityDefiner: boolean;
};

const CANONICAL_TENANT_FUNCTIONS = new Set([
  "current_organization_id",
  "current_member_role",
  "public.current_organization_id",
  "public.current_member_role",
  // Identidad del actor (no deriva tenant): centralizada en
  // 202607310002_rls_tenant_derivation_fix.sql para los filtros "solo lo
  // propio" (user_id, salesperson_id) en políticas RLS.
  "current_profile_id",
  "public.current_profile_id",
]);

const authUidPattern = /\bauth\s*\.\s*uid\s*\(\s*\)/gi;
const functionStartPattern =
  /create\s+(?:or\s+replace\s+)?function\s+((?:"?\w+"?\.)?"?\w+"?)\s*\(/gi;
const dollarTagPattern = /\bas\s+(\$[a-zA-Z_]*\$)/i;
const doBlockPattern = /\bdo\s+(\$[a-zA-Z_]*\$)/gi;
const policyStartPattern = /\bcreate\s+policy\s+(?:"([^"]+)"|(\w+))?/gi;
// variable [tipo] := auth.uid(); el identificador es el primer token de la
// línea y puede llevar la declaración de tipo entre medio.
const auditAssignmentPattern =
  /^\s*([a-zA-Z_]\w*)\b[^;:]*:=\s*auth\s*\.\s*uid\s*\(\s*\)/i;
const auditIdentifierPattern = /(^|_)(actor_id|created_by|updated_by|recorded_by)$/i;
const auditDefaultPattern =
  /\b(created_by|updated_by|recorded_by|\w+_actor_id)\b[^;\n]*\bdefault\s+auth\s*\.\s*uid\s*\(\s*\)/i;
const tenantComparisonPattern =
  /(organization_id|member_role|\brole\b)\s*(=|<>|!=|is\s+distinct\s+from)\s*auth\s*\.\s*uid\s*\(\s*\)|auth\s*\.\s*uid\s*\(\s*\)\s*(=|<>|!=|is\s+distinct\s+from)\s*(organization_id|member_role|\brole\b)/i;
const sessionGuardPattern = /\bauth\s*\.\s*uid\s*\(\s*\)\s+is\s+(not\s+)?null\b/i;
const profilesPattern = /\bfrom\s+(?:public\s*\.\s*)?profiles\b/i;

function normalizeIdentifier(raw: string) {
  return raw.replace(/"/g, "").toLowerCase();
}

// Elimina comentarios de línea preservando longitud y saltos para que los
// índices coincidan con el archivo original. Los bloques dollar-quoted se
// conservan: contienen SQL ejecutable (execute $sql$ create policy ... $sql$)
// y deben analizarse.
function stripLineComments(sql: string) {
  return sql.replace(/--[^\n]*/g, (comment) => " ".repeat(comment.length));
}

function lineNumberAt(sql: string, index: number) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (sql[i] === "\n") line += 1;
  }
  return line;
}

function lineAt(sql: string, index: number) {
  const start = sql.lastIndexOf("\n", index) + 1;
  const end = sql.indexOf("\n", index);
  return sql.slice(start, end === -1 ? sql.length : end).trim();
}

// Localiza regiones sintácticas relevantes: funciones (cuerpo dollar-quoted),
// bloques do y políticas RLS (hasta el ";" a profundidad 0 de paréntesis).
export function findRegions(sql: string): Region[] {
  const regions: Region[] = [];

  functionStartPattern.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = functionStartPattern.exec(sql))) {
    const header = sql.slice(match.index, match.index + 2000);
    const tagMatch = dollarTagPattern.exec(header);
    if (!tagMatch || tagMatch.index > 500) continue;
    const tag = tagMatch[1];
    const bodyStart = match.index + tagMatch.index + tagMatch[0].length;
    const bodyEnd = sql.indexOf(tag, bodyStart);
    if (bodyEnd === -1) continue;
    regions.push({
      kind: "function",
      name: normalizeIdentifier(match[1]),
      start: match.index,
      end: bodyEnd + tag.length,
      securityDefiner: /security\s+definer/i.test(
        sql.slice(match.index, bodyStart),
      ),
    });
    functionStartPattern.lastIndex = bodyEnd + tag.length;
  }

  doBlockPattern.lastIndex = 0;
  while ((match = doBlockPattern.exec(sql))) {
    const tag = match[1];
    const bodyStart = match.index + match[0].length;
    const bodyEnd = sql.indexOf(tag, bodyStart);
    if (bodyEnd === -1) continue;
    regions.push({
      kind: "block",
      name: "do",
      start: match.index,
      end: bodyEnd + tag.length,
      securityDefiner: false,
    });
    doBlockPattern.lastIndex = bodyEnd + tag.length;
  }

  policyStartPattern.lastIndex = 0;
  while ((match = policyStartPattern.exec(sql))) {
    let depth = 0;
    let end = sql.length;
    for (let i = policyStartPattern.lastIndex; i < sql.length; i += 1) {
      const char = sql[i];
      if (char === "(") depth += 1;
      if (char === ")") depth -= 1;
      if (char === ";" && depth <= 0) {
        end = i;
        break;
      }
    }
    regions.push({
      kind: "policy",
      name: match[1] ?? match[2] ?? "",
      start: match.index,
      end,
      securityDefiner: false,
    });
  }

  return regions;
}

function innermostRegion(regions: Region[], index: number) {
  return regions
    .filter((region) => region.start <= index && index < region.end)
    .sort((a, b) => a.end - a.start - (b.end - b.start))[0];
}

function classifyUsage(
  sql: string,
  regions: Region[],
  index: number,
): { classification: AuthUidClassification; reason: string } {
  const line = lineAt(sql, index);
  const windowStart = Math.max(0, index - 250);
  const window = sql
    .slice(windowStart, index + 250)
    .replace(/\s+/g, " ");
  const region = innermostRegion(regions, index);

  if (region?.kind === "policy") {
    const viaProfiles = profilesPattern.test(window)
      ? " con subconsulta a profiles"
      : "";
    return {
      classification: "prohibited",
      reason:
        `auth.uid() en cláusula USING/WITH CHECK de la política ` +
        `"${region.name}"${viaProfiles}; deriva tenant fuera de las ` +
        "funciones canónicas (ADR 0061)",
    };
  }

  if (tenantComparisonPattern.test(window)) {
    return {
      classification: "prohibited",
      reason:
        "auth.uid() comparado contra organization_id/rol: derivación de " +
        "tenant prohibida; use public.current_organization_id() / " +
        "public.current_member_role() (ADR 0061)",
    };
  }

  if (region?.kind === "function" && CANONICAL_TENANT_FUNCTIONS.has(region.name)) {
    return {
      classification: "allowed",
      reason: `definición de la función canónica ${region.name}()`,
    };
  }

  const assignment = auditAssignmentPattern.exec(line);
  if (assignment && auditIdentifierPattern.test(assignment[1])) {
    return {
      classification: "allowed",
      reason: `captura del actor para auditoría (${assignment[1]})`,
    };
  }
  if (auditDefaultPattern.test(line)) {
    return {
      classification: "allowed",
      reason: "captura del actor para auditoría (default de columna)",
    };
  }

  if (sessionGuardPattern.test(line)) {
    return {
      classification: "review",
      reason:
        "guardia de sesión sobre auth.uid(): no deriva tenant pero no es " +
        "captura de auditoría; confirme que es solo un chequeo de identidad",
    };
  }
  if (profilesPattern.test(window)) {
    return {
      classification: "review",
      reason:
        "auth.uid() próximo a una subconsulta a profiles: verifique que no " +
        "deriva organización ni rol",
    };
  }
  if (region?.kind === "function" && region.securityDefiner) {
    return {
      classification: "review",
      reason:
        `auth.uid() dentro de la función security definer ${region.name}(): ` +
        "verifique que no deriva tenant",
    };
  }
  return {
    classification: "review",
    reason: "uso de auth.uid() no clasificado como permitido",
  };
}

export function analyzeMigration(source: MigrationSource): AuthUidUsage[] {
  const sql = stripLineComments(source.content);
  const regions = findRegions(sql);
  const usages: AuthUidUsage[] = [];
  authUidPattern.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = authUidPattern.exec(sql))) {
    const { classification, reason } = classifyUsage(sql, regions, match.index);
    usages.push({
      file: source.name,
      line: lineNumberAt(sql, match.index),
      classification,
      reason,
      snippet: lineAt(source.content, match.index),
    });
  }
  return usages;
}

export function verifyTenantDerivation(
  migrations: MigrationSource[],
  grandfatheredThrough: string = GRANDFATHERED_THROUGH,
): TenantDerivationReport {
  const sorted = [...migrations].sort((a, b) => a.name.localeCompare(b.name));
  const failures: string[] = [];
  // La frontera es una cota lexicográfica sobre el nombre (cronológica por
  // el prefijo timestamp): se escanan solo las migraciones posteriores.
  const postFrontier = sorted.filter(
    (migration) => migration.name.localeCompare(grandfatheredThrough) > 0,
  );
  const scanned = postFrontier.map((migration) => migration.name);
  const usages = postFrontier.flatMap((migration) =>
    analyzeMigration(migration),
  );

  const allowed = usages.filter((u) => u.classification === "allowed");
  const prohibited = usages.filter((u) => u.classification === "prohibited");
  const review = usages.filter((u) => u.classification === "review");
  for (const usage of [...prohibited, ...review]) {
    const label =
      usage.classification === "prohibited" ? "PROHIBIDO" : "REQUIERE REVISIÓN";
    failures.push(
      `${usage.file}:${usage.line}: ${label} — ${usage.reason}\n` +
        `    ${usage.snippet}`,
    );
  }

  return {
    grandfatheredThrough,
    scanned,
    usages,
    allowed,
    prohibited,
    review,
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
  const result = verifyTenantDerivation(migrations);
  console.log(
    JSON.stringify(
      {
        status: result.failures.length ? "failed" : "passed",
        grandfatheredThrough: result.grandfatheredThrough,
        migrations: migrations.length,
        migrationsGrandfathered: migrations.length - result.scanned.length,
        migrationsScanned: result.scanned.length,
        authUidUsages: result.usages.length,
        allowed: result.allowed.length,
        prohibited: result.prohibited,
        review: result.review,
        failures: result.failures,
      },
      null,
      2,
    ),
  );
  if (result.failures.length) process.exit(1);
}
