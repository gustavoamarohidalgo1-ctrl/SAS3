import type { RateLimitDecision } from "./fixed-window-rate-limiter.ts";

const allowedKeys = new Set(["allowed", "limit", "remaining", "resetAt"]);

export function parseClientTelemetryQuota(
  value: unknown,
): RateLimitDecision {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("La respuesta de cuota distribuida no es válida.");
  }
  const quota = value as Record<string, unknown>;
  if (
    Object.keys(quota).some((key) => !allowedKeys.has(key)) ||
    Object.keys(quota).length !== allowedKeys.size ||
    typeof quota.allowed !== "boolean" ||
    !Number.isSafeInteger(quota.limit) ||
    (quota.limit as number) < 1 ||
    !Number.isSafeInteger(quota.remaining) ||
    (quota.remaining as number) < 0 ||
    (quota.remaining as number) > (quota.limit as number) ||
    typeof quota.resetAt !== "string"
  ) {
    throw new TypeError("La respuesta de cuota distribuida no es válida.");
  }
  const resetAt = Date.parse(quota.resetAt);
  if (!Number.isFinite(resetAt)) {
    throw new TypeError("La respuesta de cuota distribuida no es válida.");
  }
  return {
    allowed: quota.allowed,
    limit: quota.limit as number,
    remaining: quota.remaining as number,
    resetAt,
  };
}
