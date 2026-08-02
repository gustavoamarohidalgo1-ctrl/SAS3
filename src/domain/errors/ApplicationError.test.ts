import { describe, expect, it } from "vitest";
import {
  ApplicationError,
  applicationErrorPresentation,
  toApplicationError,
} from "./ApplicationError";

describe("ApplicationError", () => {
  it("conserva un código estable y una referencia no sensible", () => {
    const error = new ApplicationError(
      "PAYMENT_EXCEEDS_BALANCE",
      "El pago supera el saldo pendiente.",
      409,
      { operationId: "12345678-1234-1234-1234-123456789abc" },
    );

    expect(applicationErrorPresentation(error)).toEqual({
      message: "El pago supera el saldo pendiente.",
      reference: "12345678",
      retriable: false,
    });
  });

  it("no expone el mensaje de una excepción interna desconocida", () => {
    const internal = new Error("password=secret");
    const normalized = toApplicationError(internal);

    expect(normalized.safeMessage).toBe("La operación no se completó.");
    expect(normalized.cause).toBe(internal);
    expect(normalized.retriable).toBe(true);
  });
});
