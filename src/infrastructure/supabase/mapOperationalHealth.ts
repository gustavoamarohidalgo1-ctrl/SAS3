import type { OperationalHealth } from "../../domain/contracts/OperationalHealth";

export function mapOperationalHealth(payload: unknown): OperationalHealth {
  if (!payload || typeof payload !== "object") {
    throw new Error("La señal de salud operativa no es válida.");
  }
  const value = payload as Record<string, unknown>;
  const number = (key: keyof OperationalHealth) => {
    const parsed = Number(value[key]);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error("La señal de salud operativa no es válida.");
    }
    return parsed;
  };
  if (typeof value.computedAt !== "string" || !value.computedAt) {
    throw new Error("La señal de salud operativa no es válida.");
  }
  return {
    computedAt: value.computedAt,
    outboxPending: number("outboxPending"),
    outboxOldestSeconds: number("outboxOldestSeconds"),
    messagesQueued: number("messagesQueued"),
    pendingApprovals: number("pendingApprovals"),
    recentProviderFailures: number("recentProviderFailures"),
    documentsPending: number("documentsPending"),
    recentDocumentFailures: number("recentDocumentFailures"),
    openReconciliationExceptions: number("openReconciliationExceptions"),
    deadLetters: number("deadLetters"),
  };
}
