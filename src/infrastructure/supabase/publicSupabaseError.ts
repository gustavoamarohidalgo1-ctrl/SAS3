import { ApplicationError } from "../../domain/errors/ApplicationError";

const safeDatabaseCodes = new Set([
  "CC404",
  "CCFOR",
  "CCIDM",
  "CCNFD",
  "CCVAL",
  "42501",
]);

type SupabaseErrorShape = {
  code?: unknown;
  message?: unknown;
};

export function publicSupabaseError(
  cause: unknown,
  fallback = "No se pudo completar la operación.",
) {
  if (!cause || typeof cause !== "object") {
    return new ApplicationError("OPERATION_FAILED", fallback, 500, {
      cause,
      retriable: true,
    });
  }
  const error = cause as SupabaseErrorShape;
  const code = typeof error.code === "string" ? error.code : "";
  const message = typeof error.message === "string" ? error.message.trim() : "";
  const safeMessage =
    safeDatabaseCodes.has(code) && message.length <= 300 ? message : fallback;
  if (["CCFOR", "42501"].includes(code)) {
    return new ApplicationError("PERMISSION_DENIED", safeMessage, 403, { cause });
  }
  if (["CC404", "CCNFD"].includes(code)) {
    return new ApplicationError("RESOURCE_NOT_FOUND", safeMessage, 404, { cause });
  }
  if (code === "CCIDM") {
    return new ApplicationError("CONFLICT", safeMessage, 409, { cause });
  }
  if (code === "CCVAL") {
    return new ApplicationError("VALIDATION_FAILED", safeMessage, 422, { cause });
  }
  return new ApplicationError("OPERATION_FAILED", safeMessage, 500, {
    cause,
    retriable: true,
  });
}

export function throwIfSupabaseError(
  cause: unknown,
  fallback?: string,
): void {
  if (cause) throw publicSupabaseError(cause, fallback);
}
