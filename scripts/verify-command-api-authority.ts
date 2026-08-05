import { readFileSync, readdirSync } from "node:fs";

const contract = readFileSync("shared/command-api-contract.ts", "utf8");
const edge = readFileSync("supabase/functions/command-api-v1/index.ts", "utf8");
const authHelper = readFileSync(
  "supabase/functions/_shared/require-auth.ts",
  "utf8",
);
const keyResolver = readFileSync(
  "supabase/functions/_shared/supabase-keys.ts",
  "utf8",
);
const config = readFileSync("supabase/config.toml", "utf8");
// La fuente canónica del esquema es supabase/migrations/ en orden.
const sql = readdirSync("supabase/migrations")
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .map((file) => readFileSync(`supabase/migrations/${file}`, "utf8"))
  .join("\n");

const failures: string[] = [];
const rpcs = [
  "create_invoice",
  "register_payment",
  "register_bulk_payment",
  "register_payment_promise",
  "record_credit_evaluation",
];
for (const rpc of rpcs) {
  if (!contract.includes(`"${rpc}"`)) {
    failures.push(`${rpc}: no está declarado por el contrato`);
  }
  if (!new RegExp(
    `create or replace function public\\.${rpc}\\s*\\(`,
    "iu",
  ).test(sql)) {
    failures.push(`${rpc}: no existe como autoridad PostgreSQL`);
  }
  if (!new RegExp(
    `grant execute on function public\\.${rpc}\\s*\\([\\s\\S]{0,180}?\\)\\s*to authenticated`,
    "iu",
  ).test(sql)) {
    failures.push(`${rpc}: authenticated no posee un grant explícito`);
  }
}
if (
  !edge.includes("supabase.rpc(call.rpc, call.args)") ||
  /\b(insert|update|delete)\s+(into|public\.)/iu.test(edge)
) {
  failures.push("la Edge Function no delega exclusivamente en RPC");
}
if (
  edge.includes("supabaseSecretKey") ||
  !edge.includes("supabasePublishableKey") ||
  !keyResolver.includes('"SUPABASE_ANON_KEY"') ||
  !edge.includes("requireUserJwt(authorization)") ||
  !authHelper.includes('`${baseUrl.replace(/\\/+$/u, "")}/auth/v1/user`') ||
  !authHelper.includes("supabasePublishableKey()")
) {
  failures.push("la frontera JWT puede omitir la identidad del usuario");
}
if (
  /\borganization_?id\b/iu.test(contract) ||
  /\borganization_?id\b/iu.test(edge)
) {
  failures.push("el transporte acepta un selector de organización");
}
if (
  !config.includes("[functions.command-api-v1]") ||
  !config.match(
    /\[functions\.command-api-v1\]\s+verify_jwt = true/iu,
  ) ||
  !edge.includes("Idempotency-Key") ||
  !edge.includes("parseCommandApiRequest(")
) {
  failures.push("la autenticación interna o idempotencia no es verificable");
}
for (const table of [
  "invoices",
  "payments",
  "payment_promises",
  "credit_evaluations",
]) {
  if (!sql.includes(`${table}_require_administrator_mfa`)) {
    failures.push(`${table}: no conserva MFA administrativo`);
  }
}

console.log(
  JSON.stringify({
    status: failures.length === 0 ? "passed" : "failed",
    commands: rpcs.length,
    authentication: "jwt",
    serviceRole: false,
    organizationSelector: false,
    authoritativeRpcs: rpcs.length,
    failures,
  }),
);
if (failures.length > 0) process.exit(1);
