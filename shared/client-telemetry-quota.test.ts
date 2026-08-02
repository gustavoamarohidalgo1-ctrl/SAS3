import { describe, expect, it } from "vitest";
import { parseClientTelemetryQuota } from "../supabase/functions/_shared/client-telemetry-quota";

describe("contrato de cuota distribuida de telemetría", () => {
  it("convierte la decisión PostgreSQL al contrato HTTP", () => {
    expect(
      parseClientTelemetryQuota({
        allowed: true,
        limit: 20,
        remaining: 19,
        resetAt: "2026-07-27T18:45:00+00:00",
      }),
    ).toEqual({
      allowed: true,
      limit: 20,
      remaining: 19,
      resetAt: Date.parse("2026-07-27T18:45:00+00:00"),
    });
  });

  it.each([
    [null],
    [[]],
    [{ allowed: true, limit: 20, remaining: 21, resetAt: "2026-07-27" }],
    [{ allowed: true, limit: 20, remaining: 19, resetAt: "invalid" }],
    [
      {
        allowed: true,
        limit: 20,
        remaining: 19,
        resetAt: "2026-07-27T18:45:00Z",
        actorId: "private",
      },
    ],
  ])("rechaza una decisión inválida o con dimensiones adicionales: %#", (value) => {
    expect(() => parseClientTelemetryQuota(value)).toThrow(TypeError);
  });
});
