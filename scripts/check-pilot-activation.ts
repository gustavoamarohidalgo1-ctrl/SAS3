/**
 * Pilot activation health check against public.activation_events_daily
 * (migration supabase/migrations/202607310001_activation_funnel.sql).
 *
 * The pilot dies silently when the pilot tenant stops generating activation
 * events. This check reads the PII-free daily aggregate and reports:
 *
 *   - FAILING (exit 1): the pilot organization has NO activation event of any
 *     kind in the last PILOT_ACTIVATION_WINDOW_DAYS days (default 7), or the
 *     organization does not exist.
 *   - WARNING (exit 0, status "warning"): there are events in the base window
 *     but no `payment.registered` event in the longer payment window (2x the
 *     base window). Payments are the pilot's real value signal; imports and
 *     promises without payments mean the pilot is not converting.
 *   - OK (exit 0): events in the base window and at least one payment in the
 *     payment window.
 *
 * Usage:
 *   PILOT_DATABASE_URL=postgres://... \
 *   PILOT_ORGANIZATION_ID=uuid \
 *   npx tsx scripts/check-pilot-activation.ts
 *
 * DATABASE_URL is accepted as fallback for PILOT_DATABASE_URL.
 * PILOT_ACTIVATION_WINDOW_DAYS overrides the base window (positive integer,
 * default 7); the payment window is always 2x the base window.
 *
 * Prints a JSON summary {status, organizationId, windowDays,
 * paymentWindowDays, lastEventDay, countsByEvent, paymentEventsInWindow,
 * reason}. Configuration problems (missing/invalid environment, --dry-run)
 * exit 2 with an actionable message, never a stack trace.
 */
import { pathToFileURL } from "node:url";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export const DEFAULT_WINDOW_DAYS = 7;
export const PAYMENT_WINDOW_MULTIPLIER = 2;
export const PAYMENT_EVENT = "payment.registered";

export const ACTIVATION_EVENT_NAMES = [
  "csv_import.completed",
  "payment.registered",
  "promise.registered",
  "client.created",
] as const;

export interface QueryResult {
  rows: Array<Record<string, unknown>>;
  rowCount?: number | null;
}

export interface PgQueryable {
  query(text: string, params?: unknown[]): Promise<QueryResult>;
}

export interface CheckConfig {
  databaseUrl: string;
  organizationId: string;
  windowDays: number;
  paymentWindowDays: number;
}

export type ConfigOutcome =
  | { ok: true; config: CheckConfig }
  | { ok: false; error: string };

/** Resolves and validates configuration from the environment. Returns an
 *  actionable error (exit 2 territory) instead of throwing. */
export function configFromEnv(
  env: Record<string, string | undefined>,
  options: { dryRun?: boolean } = {},
): ConfigOutcome {
  if (options.dryRun) {
    return {
      ok: false,
      error:
        "--dry-run is not supported: this check is read-only and only makes " +
        "sense against the real pilot database. Set PILOT_DATABASE_URL (or " +
        "DATABASE_URL) and PILOT_ORGANIZATION_ID and run without --dry-run.",
    };
  }
  const databaseUrl = env.PILOT_DATABASE_URL ?? env.DATABASE_URL;
  if (!databaseUrl) {
    return {
      ok: false,
      error:
        "PILOT_DATABASE_URL (or DATABASE_URL) is required: provide the " +
        "Postgres connection string of the pilot database, e.g. " +
        "PILOT_DATABASE_URL=postgres://... npx tsx scripts/check-pilot-activation.ts",
    };
  }
  const organizationId = env.PILOT_ORGANIZATION_ID;
  if (!organizationId) {
    return {
      ok: false,
      error:
        "PILOT_ORGANIZATION_ID is required: provide the UUID of the pilot " +
        "organization (public.organizations.id).",
    };
  }
  if (!uuidPattern.test(organizationId)) {
    return {
      ok: false,
      error:
        `PILOT_ORGANIZATION_ID must be a UUID, got ${JSON.stringify(organizationId)}. ` +
        "Use the id of the pilot row in public.organizations.",
    };
  }
  const rawWindow = env.PILOT_ACTIVATION_WINDOW_DAYS;
  const windowDays = rawWindow === undefined ? DEFAULT_WINDOW_DAYS : Number(rawWindow);
  if (!Number.isInteger(windowDays) || windowDays < 1) {
    return {
      ok: false,
      error:
        `PILOT_ACTIVATION_WINDOW_DAYS must be a positive integer, got ` +
        `${JSON.stringify(rawWindow)}.`,
    };
  }
  return {
    ok: true,
    config: {
      databaseUrl,
      organizationId,
      windowDays,
      paymentWindowDays: windowDays * PAYMENT_WINDOW_MULTIPLIER,
    },
  };
}

export type ActivationStatus = "ok" | "warning" | "failing";

export interface ActivationReport {
  status: ActivationStatus;
  organizationId: string;
  windowDays: number;
  paymentWindowDays: number;
  lastEventDay: string | null;
  countsByEvent: Record<string, number>;
  paymentEventsInWindow: number;
  reason: string;
}

interface WindowRow {
  eventName: string;
  windowCount: number;
  paymentWindowCount: number;
}

/** Pure decision rule, separated from I/O for testing. */
export function evaluateActivation(input: {
  organizationId: string;
  organizationExists: boolean;
  windowDays: number;
  paymentWindowDays: number;
  lastEventDay: string | null;
  rows: WindowRow[];
}): ActivationReport {
  const countsByEvent: Record<string, number> = {};
  for (const eventName of ACTIVATION_EVENT_NAMES) countsByEvent[eventName] = 0;
  let paymentEventsInWindow = 0;
  for (const row of input.rows) {
    countsByEvent[row.eventName] = row.windowCount;
    if (row.eventName === PAYMENT_EVENT) {
      paymentEventsInWindow = row.paymentWindowCount;
    }
  }
  const base: Omit<ActivationReport, "status" | "reason"> = {
    organizationId: input.organizationId,
    windowDays: input.windowDays,
    paymentWindowDays: input.paymentWindowDays,
    lastEventDay: input.lastEventDay,
    countsByEvent,
    paymentEventsInWindow,
  };
  if (!input.organizationExists) {
    return {
      ...base,
      status: "failing",
      reason:
        `Pilot organization ${input.organizationId} does not exist in ` +
        "public.organizations; verify PILOT_ORGANIZATION_ID.",
    };
  }
  const eventsInWindow = Object.values(countsByEvent).reduce(
    (total, count) => total + count,
    0,
  );
  if (eventsInWindow === 0) {
    return {
      ...base,
      status: "failing",
      reason:
        `No activation events in the last ${input.windowDays} day(s)` +
        (input.lastEventDay
          ? `; last event was on ${input.lastEventDay}. The pilot is going silent.`
          : " and no event was ever recorded. The pilot never activated."),
    };
  }
  if (paymentEventsInWindow === 0) {
    return {
      ...base,
      status: "warning",
      reason:
        `Activity exists in the last ${input.windowDays} day(s) but no ` +
        `${PAYMENT_EVENT} event in the last ${input.paymentWindowDays} day(s); ` +
        "the pilot is not converting payments.",
    };
  }
  return {
    ...base,
    status: "ok",
    reason:
      `Activation events present in the last ${input.windowDays} day(s) and ` +
      `${paymentEventsInWindow} ${PAYMENT_EVENT} event(s) in the last ` +
      `${input.paymentWindowDays} day(s).`,
  };
}

const ORGANIZATION_QUERY = `select 1 from public.organizations where id = $1`;

const LAST_EVENT_QUERY = `select max(day)::text as last_event_day
  from public.activation_events_daily
  where organization_id = $1`;

const WINDOW_COUNTS_QUERY = `select event_name,
    coalesce(sum(event_count) filter (where day > current_date - $2::int), 0)::int as window_count,
    coalesce(sum(event_count) filter (where day > current_date - $3::int), 0)::int as payment_window_count
  from public.activation_events_daily
  where organization_id = $1
    and day > current_date - $3::int
  group by event_name`;

export async function checkPilotActivation(
  client: PgQueryable,
  options: { organizationId: string; windowDays: number; paymentWindowDays: number },
): Promise<ActivationReport> {
  const { organizationId, windowDays, paymentWindowDays } = options;
  const organization = await client.query(ORGANIZATION_QUERY, [organizationId]);
  const lastEvent = await client.query(LAST_EVENT_QUERY, [organizationId]);
  const windowCounts = await client.query(WINDOW_COUNTS_QUERY, [
    organizationId,
    windowDays,
    paymentWindowDays,
  ]);
  const rows: WindowRow[] = windowCounts.rows.map((row) => ({
    eventName: String(row.event_name),
    windowCount: Number(row.window_count),
    paymentWindowCount: Number(row.payment_window_count),
  }));
  const lastEventDay = lastEvent.rows[0]?.last_event_day;
  return evaluateActivation({
    organizationId,
    organizationExists: organization.rows.length > 0,
    windowDays,
    paymentWindowDays,
    lastEventDay: lastEventDay === null || lastEventDay === undefined ? null : String(lastEventDay),
    rows,
  });
}

const USAGE = `Usage: npx tsx scripts/check-pilot-activation.ts

Fails when the pilot organization stops generating activation events
(public.activation_events_daily); warns when activity continues but no
payment.registered event lands in the payment window (2x the base window).

Environment:
  PILOT_DATABASE_URL             Pilot Postgres URL (fallback: DATABASE_URL).
  DATABASE_URL                   Used when PILOT_DATABASE_URL is unset.
  PILOT_ORGANIZATION_ID          Pilot organization UUID (required).
  PILOT_ACTIVATION_WINDOW_DAYS   Base window in days (default 7).

Exit codes: 0 ok/warning, 1 failing or unexpected error, 2 configuration
error (missing/invalid environment or --dry-run).`;

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg === "--help" || arg === "-h")) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  const outcome = configFromEnv(process.env, { dryRun: args.includes("--dry-run") });
  if (!outcome.ok) {
    process.stderr.write(`${outcome.error}\n`);
    process.exitCode = 2;
    return;
  }
  const { config } = outcome;
  const { default: pg } = await import("pg");
  const client = new pg.Client({
    connectionString: config.databaseUrl,
    application_name: "cobraclaro-pilot-activation-check",
  });
  let report: ActivationReport;
  try {
    await client.connect();
    report = await checkPilotActivation(client, {
      organizationId: config.organizationId,
      windowDays: config.windowDays,
      paymentWindowDays: config.paymentWindowDays,
    });
  } catch (error) {
    process.stderr.write(
      `Pilot activation check could not query the database: ${
        error instanceof Error ? error.message : String(error)
      } Verify PILOT_DATABASE_URL connectivity and credentials.\n`,
    );
    process.exitCode = 1;
    return;
  } finally {
    await client.end().catch(() => undefined);
  }
  process.stdout.write(`${JSON.stringify(report)}\n`);
  if (report.status === "failing") process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  });
}
