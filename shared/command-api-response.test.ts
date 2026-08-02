import { describe, expect, it } from "vitest";
import {
  classifyCommandRpcError,
  commandApiCorsHeaders,
} from "./command-api-response";

describe("command API response policy", () => {
  it.each([
    [
      { code: "CCMFA", message: "texto que puede cambiar" },
      [403, "mfa_required"],
    ],
    [
      { code: "CCIDM", message: "texto que puede cambiar" },
      [409, "idempotency_conflict"],
    ],
    [
      { code: "CCVAL", message: "texto que puede cambiar" },
      [422, "command_rejected"],
    ],
    [
      { code: "42501", message: "Esta operación requiere MFA." },
      [403, "mfa_required"],
    ],
    [
      { code: "P0001", message: "La clave idempotente fue usada con otra solicitud." },
      [409, "idempotency_conflict"],
    ],
    [
      { code: "P0001", message: "El monto supera el saldo." },
      [422, "command_rejected"],
    ],
    [
      { code: "XX000", message: "internal details" },
      [500, "command_failed"],
    ],
  ])("clasifica %j sin exponer detalles internos", (error, expected) => {
    const result = classifyCommandRpcError(error);
    expect([result.status, result.code]).toEqual(expected);
    expect(result.message).not.toContain(error.message);
  });

  it("solo habilita CORS para el origen exacto configurado", () => {
    expect(
      commandApiCorsHeaders(
        "https://app.cobraclaro.example",
        "https://app.cobraclaro.example",
      ),
    ).toMatchObject({
      "Access-Control-Allow-Origin": "https://app.cobraclaro.example",
      Vary: "Origin",
    });
    expect(
      commandApiCorsHeaders(
        "https://evil.example",
        "https://app.cobraclaro.example",
      ),
    ).toEqual({});
    expect(commandApiCorsHeaders(null, undefined)).toEqual({});
  });
});
