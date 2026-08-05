export interface OperationalHealth {
  computedAt: string;
  outboxPending: number;
  outboxOldestSeconds: number;
  messagesQueued: number;
  pendingApprovals: number;
  recentProviderFailures: number;
  documentsPending: number;
  recentDocumentFailures: number;
  openReconciliationExceptions: number;
  deadLetters: number;
}
