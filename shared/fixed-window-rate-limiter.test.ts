import { describe, expect, it } from "vitest";
import { FixedWindowRateLimiter } from "../supabase/functions/_shared/fixed-window-rate-limiter";

describe("FixedWindowRateLimiter", () => {
  it("acepta hasta el límite y devuelve una decisión 429 verificable", () => {
    const limiter = new FixedWindowRateLimiter(2, 60_000, 10);

    expect(limiter.consume("session-a", 1_000)).toEqual({
      allowed: true,
      limit: 2,
      remaining: 1,
      resetAt: 61_000,
    });
    expect(limiter.consume("session-a", 2_000).remaining).toBe(0);
    expect(limiter.consume("session-a", 3_000)).toEqual({
      allowed: false,
      limit: 2,
      remaining: 0,
      resetAt: 61_000,
    });
  });

  it("abre una ventana nueva después del reset", () => {
    const limiter = new FixedWindowRateLimiter(1, 1_000, 10);
    limiter.consume("session-a", 10);

    expect(limiter.consume("session-a", 1_010)).toMatchObject({
      allowed: true,
      remaining: 0,
      resetAt: 2_010,
    });
  });

  it("mantiene memoria acotada al recibir muchas claves", () => {
    const limiter = new FixedWindowRateLimiter(1, 60_000, 2);
    limiter.consume("session-a", 0);
    limiter.consume("session-b", 1);
    limiter.consume("session-c", 2);

    expect(limiter.consume("session-a", 3).allowed).toBe(true);
  });
});
