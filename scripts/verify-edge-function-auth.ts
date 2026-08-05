import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Gate de autenticación de Edge Functions. Las functions con JWT de usuario
// se despliegan con verify_jwt = true (supabase/config.toml); el resto se
// autoprotege en código. Este gate recorre supabase/functions/∗/index.ts y
// exige que cada function invoque al menos uno de los validadores catalogados
// abajo y que pase por el helper compartido
// supabase/functions/_shared/require-auth.ts (salvo las exenciones explícitas
// cuya autenticación se delega por completo a RPCs autorizadoras); una
// function nueva sin autenticación (o sin entrada en el mapa) hace fallar CI.

type AuthMechanism = {
  description: string;
  // Cada conjunto exige que TODAS sus subcadenas aparezcan en el handler;
  // basta con que un conjunto coincida para dar el mecanismo por presente.
  patterns: string[][];
};

const authMechanisms: Record<string, AuthMechanism> = {
  "worker-secret": {
    description:
      "secreto propio del worker (x-worker-secret con comparación en tiempo constante)",
    patterns: [["requireWorkerSecret("]],
  },
  "slo-ingest-secret": {
    description:
      "secreto compartido de ingesta SLO (x-slo-ingest-secret con comparación en tiempo constante)",
    patterns: [["requireSharedSecret(", "x-slo-ingest-secret"]],
  },
  "provisioning-secret": {
    description:
      "secreto compartido de aprovisionamiento (x-provisioning-secret con comparación en tiempo constante)",
    patterns: [["requireSharedSecret(", "x-provisioning-secret"]],
  },
  "meta-signature": {
    description:
      "firma HMAC-SHA256 de Meta (x-hub-signature-256 verificada con META_APP_SECRET)",
    patterns: [["validHmacSha256Signature(", "x-hub-signature-256", "META_APP_SECRET"]],
  },
  "payment-signature": {
    description:
      "firma HMAC-SHA256 de pasarela (x-payment-signature y secreto por organización)",
    patterns: [["validHmacSha256Signature(", "x-payment-signature", "configuredPaymentCredential("]],
  },
  "user-jwt": {
    description:
      "JWT de usuario Bearer validado con requireUserJwt o delegado a RLS",
    patterns: [
      ["requireUserJwt("],
      ["bearerToken("],
      ["auth.getUser("],
    ],
  },
  "api-key": {
    description:
      "API key cc_live_ autorizada por la RPC authorize_read_api_request",
    patterns: [["cc_live_", "authorize_read_api_request"]],
  },
  "portal-session": {
    description:
      'sesión de portal (cabecera "Authorization: Portal ...") resuelta por RPC',
    patterns: [['"Portal "', "resolve_portal_session"]],
  },
};

// Funciones exentas del helper compartido: su autenticación se delega por
// completo a RPCs autorizadoras (authorize_read_api_request,
// resolve_portal_session). Toda otra function debe importar
// ../_shared/require-auth.ts.
const helperExemptFunctions = new Set(["customer-portal", "read-api-v1"]);

// Mapa explícito function → mecanismos aceptados; basta con que coincida uno.
// Toda function con index.ts debe aparecer aquí y toda entrada debe existir.
const expectedAuthByFunction: Record<string, string[]> = {
  "command-api-v1": ["user-jwt"],
  "create-payment-intent": ["user-jwt"],
  "customer-portal": ["portal-session"],
  "ingest-client-telemetry": ["user-jwt"],
  "ingest-slo-window": ["slo-ingest-secret"],
  "invite-team-member": ["user-jwt"],
  "process-bank-sync": ["worker-secret"],
  "process-collection-automation": ["worker-secret"],
  "process-messages": ["worker-secret"],
  "process-outbox": ["worker-secret"],
  "process-payment-refunds": ["worker-secret"],
  "process-payment-settlements": ["worker-secret"],
  "probe-financial-providers": ["worker-secret"],
  "process-financial-exports": ["worker-secret"],
  "maintain-financial-storage": ["worker-secret"],
  "process-platform-automation": ["worker-secret"],
  "anchor-financial-audit": ["worker-secret"],
  "payment-webhook": ["payment-signature"],
  "process-portfolio-imports": ["worker-secret"],
  "process-regional-analytics": ["worker-secret"],
  "process-retention": ["worker-secret"],
  "process-secure-documents": ["worker-secret"],
  "process-tax-sync": ["worker-secret"],
  "process-template-submissions": ["worker-secret"],
  "provision-organization": ["provisioning-secret"],
  "read-api-v1": ["api-key", "user-jwt"],
  "secure-document-download": ["user-jwt"],
  "send-whatsapp": ["user-jwt"],
  "whatsapp-webhook": ["meta-signature"],
};

const functionsRoot = join(process.cwd(), "supabase", "functions");

function fail(violations: string[]): never {
  throw new Error(
    `Edge function auth gate encontró ${violations.length} violación(es):\n${violations
      .map((violation) => `- ${violation}`)
      .join("\n")}`,
  );
}

function isFile(path: string) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

const functions = readdirSync(functionsRoot)
  .filter((name) => name !== "_shared")
  .filter((name) => statSync(join(functionsRoot, name)).isDirectory())
  .filter((name) => isFile(join(functionsRoot, name, "index.ts")))
  .sort();

const violations: string[] = [];
const matchedAuth = new Map<string, string>();

for (const name of functions) {
  const expected = expectedAuthByFunction[name];
  if (!expected) {
    violations.push(
      `${name}: no está catalogada; declara su mecanismo en expectedAuthByFunction ` +
        `de scripts/verify-edge-function-auth.ts`,
    );
    continue;
  }
  const source = readFileSync(join(functionsRoot, name, "index.ts"), "utf8");
  const matched = expected.find((mechanism) =>
    authMechanisms[mechanism].patterns.some((set) =>
      set.every((needle) => source.includes(needle)),
    ),
  );
  if (matched) {
    matchedAuth.set(name, matched);
  } else {
    const detail = expected
      .map((mechanism) => {
        // Reporta el conjunto de patrones más cercano a cumplirse.
        const closest = authMechanisms[mechanism].patterns
          .map((set) => set.filter((needle) => !source.includes(needle)))
          .sort((left, right) => left.length - right.length)[0];
        return `${mechanism} (${authMechanisms[mechanism].description}; ` +
          `faltan: ${closest.join(", ")})`;
      })
      .join(" o ");
    violations.push(
      `${name}: no invoca ningún validador de autenticación; se esperaba ${detail}`,
    );
  }
  if (
    !helperExemptFunctions.has(name) &&
    !source.includes('from "../_shared/require-auth.ts"')
  ) {
    violations.push(
      `${name}: no usa el helper compartido; importa ` +
        `"../_shared/require-auth.ts" o declara la exención en ` +
        `helperExemptFunctions de scripts/verify-edge-function-auth.ts`,
    );
  }
}

for (const name of Object.keys(expectedAuthByFunction)) {
  if (!functions.includes(name)) {
    violations.push(
      `${name}: está catalogada pero no existe supabase/functions/${name}/index.ts; ` +
        `ajusta expectedAuthByFunction`,
    );
  }
}

if (violations.length > 0) fail(violations);

console.log(
  JSON.stringify(
    {
      status: "passed",
      edgeFunctions: functions.length,
      auth: Object.fromEntries(
        functions.map((name) => [name, matchedAuth.get(name)]),
      ),
    },
    null,
    2,
  ),
);
