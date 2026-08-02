import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = readFileSync(
  join(process.cwd(), "public", "_headers"),
  "utf8",
);
const failures: string[] = [];
const required = [
  "default-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "X-Content-Type-Options: nosniff",
  "Permissions-Policy:",
  "Cross-Origin-Opener-Policy: same-origin",
];
for (const value of required) {
  if (!source.includes(value)) failures.push(`Falta ${value}`);
}
for (const unsafe of ["'unsafe-inline'", "'unsafe-eval'", "http:"]) {
  if (source.includes(unsafe)) failures.push(`Directiva insegura: ${unsafe}`);
}
console.log(JSON.stringify({
  status: failures.length ? "failed" : "passed",
  strictCsp: failures.length === 0,
  failures,
}, null, 2));
if (failures.length) process.exit(1);
