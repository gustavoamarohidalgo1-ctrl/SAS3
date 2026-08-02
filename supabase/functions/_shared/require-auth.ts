// Validadores de autenticación compartidos por las Edge Functions. Concentran
// la comparación en tiempo constante de secretos, la verificación HMAC de
// webhooks y la validación del JWT de usuario; el gate
// scripts/verify-edge-function-auth.ts exige su uso en cada handler.
import { constantTimeEqual } from "./observability.ts";
import { supabasePublishableKey } from "./supabase-keys.ts";

// Cada worker lee su propio secreto: WORKER_SECRET_<NOMBRE_EN_MAYÚSCULAS>
// (véase docs/WORKER_SCHEDULING.md).
export function workerSecretEnvName(workerName: string) {
  return `WORKER_SECRET_${workerName.toUpperCase().replaceAll("-", "_")}`;
}

// Devuelve null cuando la solicitud está autorizada; en caso contrario, la
// respuesta 401 que el handler debe retornar de inmediato.
export function requireSharedSecret(
  request: Request,
  options: { header: string; envName: string; requestId: string },
): Response | null {
  const configuredSecret = Deno.env.get(options.envName);
  const suppliedSecret = request.headers.get(options.header) ?? "";
  if (
    !configuredSecret ||
    !constantTimeEqual(configuredSecret, suppliedSecret)
  ) {
    return Response.json(
      { error: "No autorizado.", requestId: options.requestId },
      { status: 401 },
    );
  }
  return null;
}

// Variante para workers programados: cabecera x-worker-secret contra el
// secreto propio del worker.
export function requireWorkerSecret(
  request: Request,
  workerName: string,
  requestId: string,
): Response | null {
  return requireSharedSecret(request, {
    header: "x-worker-secret",
    envName: workerSecretEnvName(workerName),
    requestId,
  });
}

// Extrae el token Bearer de la cabecera Authorization.
export function bearerToken(request: Request): string | null {
  return request.headers.get("Authorization")?.match(/^Bearer ([^\s]+)$/u)
    ?.[1] ?? null;
}

// Valida el JWT de usuario contra el servicio Auth (la misma petición que
// hace supabase.auth.getUser) y devuelve el usuario o null.
export async function requireUserJwt(
  authorization: string | null,
): Promise<{ id: string } | null> {
  const token = authorization?.match(/^Bearer ([^\s]+)$/u)?.[1];
  const baseUrl = Deno.env.get("SUPABASE_URL");
  if (!token || !baseUrl) return null;
  try {
    const response = await fetch(
      `${baseUrl.replace(/\/+$/u, "")}/auth/v1/user`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: supabasePublishableKey(),
        },
      },
    );
    if (!response.ok) return null;
    const user = await response.json() as { id?: unknown };
    return typeof user.id === "string" ? (user as { id: string }) : null;
  } catch {
    return null;
  }
}

// Verifica una firma "sha256=<hex>" HMAC-SHA256 (p. ej. x-hub-signature-256
// de Meta) con comparación en tiempo constante.
export async function validHmacSha256Signature(
  signature: string | null,
  secret: string | undefined,
  body: string,
): Promise<boolean> {
  if (!signature || !secret) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(body),
  );
  const expected = `sha256=${
    [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
  }`;
  return constantTimeEqual(expected, signature);
}
