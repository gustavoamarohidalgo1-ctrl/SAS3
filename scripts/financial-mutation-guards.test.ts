import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("supabase/migrations/202608030004_financial_production_operations.sql", "utf8");
const guards = ["committed+requested_amount>selected.amount", "period.status='closed'",
  "consecutive_failures+1>=3", "match_status<>'matched'", "auth.role()<>'service_role'",
  "payload_sha256"];

function detectsCriticalMutation(source: string) {
  return guards.filter((guard) => !source.includes(guard));
}

describe("financial SQL mutation guard", () => {
  it("fija cada control crítico y detecta su eliminación individual", () => {
    expect(detectsCriticalMutation(migration)).toEqual([]);
    for (const guard of guards) {
      expect(detectsCriticalMutation(migration.replaceAll(guard, "mutated"))).toContain(guard);
    }
  });
});
