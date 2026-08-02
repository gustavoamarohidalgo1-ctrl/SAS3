import { describe, expect, it } from "vitest";
import { publicSupabaseError } from "./publicSupabaseError";

describe("publicSupabaseError", () => {
  it("preserves a stable public database message", () => {
    expect(publicSupabaseError({
      code: "CCVAL",
      message: "El monto no es válido.",
    })).toMatchObject({
      code: "VALIDATION_FAILED",
      httpStatus: 422,
      safeMessage: "El monto no es válido.",
    });
  });

  it("redacts an unknown infrastructure failure", () => {
    expect(publicSupabaseError({
      code: "XX000",
      message: "internal relation secret_table failed",
    })).toMatchObject({
      code: "OPERATION_FAILED",
      httpStatus: 500,
      safeMessage: "No se pudo completar la operación.",
      retriable: true,
    });
  });
});
