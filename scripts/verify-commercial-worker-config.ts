import { readFileSync } from "node:fs";

const config = readFileSync("supabase/config.toml", "utf8");
const cron = readFileSync("supabase/cron/commercial-workers.sql", "utf8");
const workers = [
  "process-portfolio-imports",
  "process-secure-documents",
  "process-template-submissions",
];
const failures: string[] = [];
for (const worker of workers) {
  if (!config.includes(`[functions.${worker}]\nverify_jwt = false`)) {
    failures.push(`${worker}: falta autenticación personalizada`);
  }
  if (!cron.includes(`'${worker}'`)) {
    failures.push(`${worker}: falta programación`);
  }
}
for (const secret of ["project_url", "publishable_key"]) {
  if (!cron.includes(`name = '${secret}'`)) {
    failures.push(`Vault: falta ${secret}`);
  }
}
// Cada worker lee su propio secreto Vault: worker_secret_<nombre del worker>.
if (!cron.includes(`'worker_secret_' || replace(worker_name, '-', '_')`)) {
  failures.push("Vault: falta la derivación del secreto por worker");
}
if (cron.includes("worker_shared_secret")) {
  failures.push("Vault: el cron aún usa el secreto compartido");
}
if (!cron.includes("'x-worker-secret', worker_secret")) {
  failures.push("Cron no envía el secreto del worker");
}
console.log(JSON.stringify({
  status: failures.length ? "failed" : "passed",
  workers: workers.length,
  failures,
}));
if (failures.length) process.exit(1);
