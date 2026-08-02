import { describe, expect, it } from "vitest";
import {
  DEFAULT_WINDOW_DAYS,
  PAYMENT_EVENT,
  PAYMENT_WINDOW_MULTIPLIER,
  checkPilotActivation,
  configFromEnv,
  evaluateActivation,
  type QueryResult,
} from "./check-pilot-activation";

const pilotOrganization = "10000000-0000-4000-8000-0000000000aa";
const windowDays = 7;
const paymentWindowDays = windowDays * PAYMENT_WINDOW_MULTIPLIER;

interface MockDatabase {
  organizationExists?: boolean;
  lastEventDay?: string | null;
  counts?: Record<string, { window: number; paymentWindow: number }>;
}

class MockClient {
  readonly queries: Array<{ text: string; params: unknown[] }> = [];

  constructor(private readonly database: MockDatabase) {}

  async query(text: string, params: unknown[] = []): Promise<QueryResult> {
    this.queries.push({ text, params });
    if (text.includes("from public.organizations")) {
      const exists = this.database.organizationExists !== false;
      return { rows: exists ? [{ "?column?": 1 }] : [], rowCount: exists ? 1 : 0 };
    }
    if (text.includes("max(day)")) {
      const lastEventDay = this.database.lastEventDay ?? null;
      return { rows: [{ last_event_day: lastEventDay }], rowCount: 1 };
    }
    if (text.includes("from public.activation_events_daily")) {
      const rows = Object.entries(this.database.counts ?? {}).map(
        ([eventName, counts]) => ({
          event_name: eventName,
          window_count: counts.window,
          payment_window_count: counts.paymentWindow,
        }),
      );
      return { rows, rowCount: rows.length };
    }
    return { rows: [], rowCount: 0 };
  }
}

function check(database: MockDatabase) {
  return checkPilotActivation(new MockClient(database), {
    organizationId: pilotOrganization,
    windowDays,
    paymentWindowDays,
  });
}

describe("configFromEnv", () => {
  const env = {
    PILOT_DATABASE_URL: "postgres://pilot.example/db",
    PILOT_ORGANIZATION_ID: pilotOrganization,
  };

  it("defaults the window to 7 days and derives a 14-day payment window", () => {
    const outcome = configFromEnv(env);
    expect(outcome).toEqual({
      ok: true,
      config: {
        databaseUrl: env.PILOT_DATABASE_URL,
        organizationId: pilotOrganization,
        windowDays: DEFAULT_WINDOW_DAYS,
        paymentWindowDays: DEFAULT_WINDOW_DAYS * PAYMENT_WINDOW_MULTIPLIER,
      },
    });
  });

  it("accepts DATABASE_URL as fallback and a custom window", () => {
    const outcome = configFromEnv({
      DATABASE_URL: "postgres://fallback.example/db",
      PILOT_ORGANIZATION_ID: pilotOrganization,
      PILOT_ACTIVATION_WINDOW_DAYS: "14",
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.config.databaseUrl).toBe("postgres://fallback.example/db");
      expect(outcome.config.windowDays).toBe(14);
      expect(outcome.config.paymentWindowDays).toBe(28);
    }
  });

  it("fails actionably (exit 2 territory) when the database URL is missing", () => {
    const outcome = configFromEnv({ PILOT_ORGANIZATION_ID: pilotOrganization });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.error).toContain("PILOT_DATABASE_URL");
  });

  it("fails actionably when the organization id is missing or not a UUID", () => {
    const missing = configFromEnv({ PILOT_DATABASE_URL: env.PILOT_DATABASE_URL });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toContain("PILOT_ORGANIZATION_ID");
    const invalid = configFromEnv({ ...env, PILOT_ORGANIZATION_ID: "not-a-uuid" });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error).toContain("UUID");
  });

  it("fails actionably for an invalid window override", () => {
    const outcome = configFromEnv({ ...env, PILOT_ACTIVATION_WINDOW_DAYS: "0" });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.error).toContain("PILOT_ACTIVATION_WINDOW_DAYS");
  });

  it("refuses --dry-run with an actionable message (exit 2 territory)", () => {
    const outcome = configFromEnv(env, { dryRun: true });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.error).toContain("--dry-run");
  });
});

describe("evaluateActivation", () => {
  it("fails when there are no events in the base window", () => {
    const report = evaluateActivation({
      organizationId: pilotOrganization,
      organizationExists: true,
      windowDays,
      paymentWindowDays,
      lastEventDay: "2026-07-01",
      rows: [],
    });
    expect(report.status).toBe("failing");
    expect(report.lastEventDay).toBe("2026-07-01");
    expect(report.reason).toContain("No activation events");
  });
});

describe("checkPilotActivation", () => {
  it("fails when the pilot organization has no recent events", async () => {
    const report = await check({
      organizationExists: true,
      lastEventDay: "2026-07-20",
      counts: { "csv_import.completed": { window: 0, paymentWindow: 3 } },
    });
    expect(report.status).toBe("failing");
    expect(report.lastEventDay).toBe("2026-07-20");
    expect(report.paymentEventsInWindow).toBe(0);
  });

  it("reports ok with a recent event and a payment in the payment window", async () => {
    const report = await check({
      organizationExists: true,
      lastEventDay: "2026-07-31",
      counts: {
        "csv_import.completed": { window: 2, paymentWindow: 2 },
        [PAYMENT_EVENT]: { window: 1, paymentWindow: 1 },
      },
    });
    expect(report.status).toBe("ok");
    expect(report.countsByEvent["csv_import.completed"]).toBe(2);
    expect(report.countsByEvent[PAYMENT_EVENT]).toBe(1);
    expect(report.paymentEventsInWindow).toBe(1);
  });

  it("warns when there is activity but no payment in the longer window", async () => {
    const report = await check({
      organizationExists: true,
      lastEventDay: "2026-07-31",
      counts: {
        "client.created": { window: 4, paymentWindow: 6 },
        "promise.registered": { window: 1, paymentWindow: 1 },
      },
    });
    expect(report.status).toBe("warning");
    expect(report.reason).toContain(PAYMENT_EVENT);
    expect(report.paymentEventsInWindow).toBe(0);
  });

  it("does not warn when the payment is old but still inside the payment window", async () => {
    const report = await check({
      organizationExists: true,
      lastEventDay: "2026-07-31",
      counts: {
        "promise.registered": { window: 2, paymentWindow: 2 },
        [PAYMENT_EVENT]: { window: 0, paymentWindow: 1 },
      },
    });
    expect(report.status).toBe("ok");
    expect(report.paymentEventsInWindow).toBe(1);
  });

  it("fails clearly when the pilot organization does not exist", async () => {
    const report = await check({ organizationExists: false });
    expect(report.status).toBe("failing");
    expect(report.reason).toContain("does not exist");
    expect(report.reason).toContain(pilotOrganization);
  });

  it("scopes every query to the pilot organization and configured windows", async () => {
    const client = new MockClient({ organizationExists: true, counts: {} });
    await checkPilotActivation(client, {
      organizationId: pilotOrganization,
      windowDays,
      paymentWindowDays,
    });
    expect(client.queries.length).toBeGreaterThanOrEqual(3);
    for (const query of client.queries) {
      expect(query.params[0]).toBe(pilotOrganization);
    }
    const windowQuery = client.queries.find((query) =>
      query.text.includes("group by event_name"),
    );
    expect(windowQuery?.params).toEqual([
      pilotOrganization,
      windowDays,
      paymentWindowDays,
    ]);
  });
});
