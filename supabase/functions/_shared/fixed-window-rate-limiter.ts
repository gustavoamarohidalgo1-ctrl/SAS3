export type RateLimitDecision = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
};

type WindowState = {
  count: number;
  resetAt: number;
};

export class FixedWindowRateLimiter {
  private readonly windows = new Map<string, WindowState>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxKeys: number,
  ) {
    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      !Number.isSafeInteger(windowMs) ||
      windowMs < 1 ||
      !Number.isSafeInteger(maxKeys) ||
      maxKeys < 1
    ) {
      throw new TypeError("La configuración de cuota no es válida.");
    }
  }

  consume(key: string, now = Date.now()): RateLimitDecision {
    if (!key) throw new TypeError("La clave de cuota es obligatoria.");
    let current = this.windows.get(key);
    if (!current || current.resetAt <= now) {
      this.makeRoom(now);
      current = { count: 0, resetAt: now + this.windowMs };
      this.windows.set(key, current);
    }
    if (current.count >= this.limit) {
      return {
        allowed: false,
        limit: this.limit,
        remaining: 0,
        resetAt: current.resetAt,
      };
    }
    current.count += 1;
    return {
      allowed: true,
      limit: this.limit,
      remaining: this.limit - current.count,
      resetAt: current.resetAt,
    };
  }

  private makeRoom(now: number) {
    if (this.windows.size < this.maxKeys) return;
    for (const [key, state] of this.windows) {
      if (state.resetAt <= now) this.windows.delete(key);
    }
    if (this.windows.size < this.maxKeys) return;
    const oldestKey = this.windows.keys().next().value as string | undefined;
    if (oldestKey) this.windows.delete(oldestKey);
  }
}
