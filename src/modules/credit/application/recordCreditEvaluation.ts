import type {
  CobraClaroSnapshot,
  DomainEvent,
} from "../../../domain/contracts/CobraClaroRepository";
import type { CreditEvaluation } from "../../../domain/models";
import { normalizeAmount } from "../../../domain/money";

export interface RecordCreditEvaluationCommand {
  commandId: string;
  eventId: string;
  evaluationId: string;
  occurredAt: string;
  evaluation: Omit<CreditEvaluation, "id" | "createdAt">;
}

export function recordCreditEvaluation(
  snapshot: CobraClaroSnapshot,
  command: RecordCreditEvaluationCommand,
): CobraClaroSnapshot {
  if (snapshot.processedCommands?.includes(command.commandId)) return snapshot;
  if (
    !Number.isFinite(command.evaluation.requestedAmount) ||
    command.evaluation.requestedAmount <= 0 ||
    !Number.isFinite(command.evaluation.availableCredit) ||
    command.evaluation.availableCredit < 0
  ) {
    throw new Error("Los montos de la evaluación son inválidos.");
  }

  const created: CreditEvaluation = {
    ...command.evaluation,
    requestedAmount: normalizeAmount(
      command.evaluation.requestedAmount,
      command.evaluation.currency,
    ),
    availableCredit: normalizeAmount(
      command.evaluation.availableCredit,
      command.evaluation.currency,
    ),
    id: command.evaluationId,
    createdAt: command.occurredAt,
  };
  const event: DomainEvent = {
    id: command.eventId,
    type: "credit-evaluation.recorded.v1",
    aggregateId: created.clientId,
    occurredAt: command.occurredAt,
    payload: {
      evaluationId: created.id,
      requestedAmount: created.requestedAmount,
      availableCredit: created.availableCredit,
      currency: created.currency,
      decision: created.decision,
    },
  };

  return {
    ...snapshot,
    evaluations: [created, ...snapshot.evaluations],
    processedCommands: [...(snapshot.processedCommands ?? []), command.commandId],
    outbox: [...(snapshot.outbox ?? []), event],
  };
}
