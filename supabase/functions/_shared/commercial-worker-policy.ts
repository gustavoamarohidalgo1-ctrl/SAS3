export type ProviderTemplateStatus =
  | "approved"
  | "provider_rejected"
  | "pending_provider";

export function normalizeProviderTemplateStatus(
  value: unknown,
): ProviderTemplateStatus {
  const status = String(value ?? "PENDING").toUpperCase();
  if (status === "APPROVED") return "approved";
  if (status === "REJECTED") return "provider_rejected";
  return "pending_provider";
}

export function isRetryableProviderStatus(status: number) {
  return status === 408 || status === 429 || status >= 500;
}

export function templateRetryDelayMs(attempt: number) {
  return Math.min(15 * 60_000, 2 ** Math.max(0, attempt) * 30_000);
}
