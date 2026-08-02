export type ApplicationErrorCode =
  | "INVOICE_NOT_FOUND"
  | "PAYMENT_EXCEEDS_BALANCE"
  | "INVALID_AMOUNT"
  | "DUPLICATE_INVOICE"
  | "TENANT_CONTEXT_MISSING"
  | "PERMISSION_DENIED"
  | "PROVIDER_UNAVAILABLE"
  | "VALIDATION_FAILED"
  | "RESOURCE_NOT_FOUND"
  | "CONFLICT"
  | "OPERATION_FAILED";

type ApplicationErrorOptions = {
  safeMessage: string;
  httpStatus: number;
  retriable?: boolean;
  operationId?: string;
  cause?: unknown;
};

export class ApplicationError extends Error {
  readonly operationId: string;
  readonly retriable: boolean;

  constructor(
    readonly code: ApplicationErrorCode,
    readonly safeMessage: string,
    readonly httpStatus: number,
    options: Omit<ApplicationErrorOptions, "safeMessage" | "httpStatus"> = {},
  ) {
    super(safeMessage, { cause: options.cause });
    this.name = "ApplicationError";
    this.operationId = options.operationId ?? crypto.randomUUID();
    this.retriable = options.retriable ?? false;
  }
}

export function toApplicationError(
  cause: unknown,
  fallbackMessage = "La operación no se completó.",
): ApplicationError {
  if (cause instanceof ApplicationError) return cause;
  return new ApplicationError("OPERATION_FAILED", fallbackMessage, 500, {
    cause,
    retriable: true,
  });
}

export function applicationErrorPresentation(cause: unknown) {
  const error = toApplicationError(cause);
  return {
    message: error.safeMessage,
    reference: error.operationId.slice(0, 8).toUpperCase(),
    retriable: error.retriable,
  };
}
