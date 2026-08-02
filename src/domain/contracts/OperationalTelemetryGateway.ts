export const activationEventNames = [
  "csv_import.completed",
  "payment.registered",
  "promise.registered",
  "client.created",
] as const;

export type ActivationEventName = (typeof activationEventNames)[number];

export interface OperationalTelemetryGateway {
  recordCapabilityError(capability: string): Promise<void>;
  recordOperationFailure?(event: {
    capability: string;
    code: string;
    operationId: string;
    retriable: boolean;
  }): Promise<void>;
  recordActivationEvent?(event: {
    capability: string;
    event: ActivationEventName;
    operationId: string;
  }): Promise<void>;
  recordWebVital?(metric: {
    name: "CLS" | "INP" | "LCP";
    value: number;
    rating: "good" | "needs-improvement" | "poor";
    navigationType: string;
    capability: string;
  }): Promise<void>;
}
