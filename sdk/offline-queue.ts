import {
  CobraClaroApiError,
  CobraClaroClient,
  CobraClaroNetworkError,
  CobraClaroProtocolError,
  assertIdempotencyKey,
  type CreateInvoiceInput,
  type CreditEvaluationInput,
  type RegisterPaymentInput,
  type RegisterPromiseInput,
} from "./client";

export type OfflineCommandDraft =
  | {
      kind: "createInvoice";
      idempotencyKey: string;
      input: CreateInvoiceInput;
    }
  | {
      kind: "registerPayment";
      idempotencyKey: string;
      input: RegisterPaymentInput;
    }
  | {
      kind: "registerPromise";
      idempotencyKey: string;
      input: RegisterPromiseInput;
    }
  | {
      kind: "evaluateCredit";
      idempotencyKey: string;
      input: CreditEvaluationInput;
    };

export type OfflineCommandStatus =
  | "pending"
  | "awaiting_authentication"
  | "awaiting_mfa"
  | "terminal_failure";

export type QueuedCommand = OfflineCommandDraft & {
  partitionKey: string;
  status: OfflineCommandStatus;
  createdAt: string;
  updatedAt: string;
  attempts: number;
  nextAttemptAt: string | null;
  lastFailureCode: string | null;
};

export type OfflineExclusiveRun<T> =
  | { acquired: true; value: T }
  | { acquired: false };

export interface OfflineCommandStore {
  get(
    partitionKey: string,
    idempotencyKey: string,
  ): Promise<QueuedCommand | null>;
  list(partitionKey: string): Promise<QueuedCommand[]>;
  insertIfAbsent(command: QueuedCommand): Promise<boolean>;
  replace(command: QueuedCommand): Promise<boolean>;
  remove(partitionKey: string, idempotencyKey: string): Promise<void>;
  runExclusiveFlush<T>(
    partitionKey: string,
    operation: () => Promise<T>,
  ): Promise<OfflineExclusiveRun<T>>;
}

export interface OfflineCommandQueueOptions {
  client: CobraClaroClient;
  store: OfflineCommandStore;
  partitionKey: string;
  now?: () => Date;
  maximumAttempts?: number;
  maximumBatchSize?: number;
}

export interface OfflineFlushResult {
  inspected: number;
  succeeded: number;
  deferred: number;
  terminalFailed: number;
  blockedBy: "authentication" | "mfa" | "concurrent_flush" | null;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export class MemoryOfflineCommandStore implements OfflineCommandStore {
  private readonly commands = new Map<string, QueuedCommand>();
  private readonly flushPartitions = new Set<string>();

  private key(partitionKey: string, idempotencyKey: string) {
    return JSON.stringify([partitionKey, idempotencyKey]);
  }

  async get(partitionKey: string, idempotencyKey: string) {
    const value = this.commands.get(this.key(partitionKey, idempotencyKey));
    return value ? clone(value) : null;
  }

  async list(partitionKey: string) {
    return [...this.commands.values()]
      .filter((command) => command.partitionKey === partitionKey)
      .map(clone);
  }

  async insertIfAbsent(command: QueuedCommand) {
    const key = this.key(command.partitionKey, command.idempotencyKey);
    if (this.commands.has(key)) return false;
    this.commands.set(key, clone(command));
    return true;
  }

  async replace(command: QueuedCommand) {
    const key = this.key(command.partitionKey, command.idempotencyKey);
    if (!this.commands.has(key)) return false;
    this.commands.set(key, clone(command));
    return true;
  }

  async remove(partitionKey: string, idempotencyKey: string) {
    this.commands.delete(this.key(partitionKey, idempotencyKey));
  }

  async runExclusiveFlush<T>(
    partitionKey: string,
    operation: () => Promise<T>,
  ): Promise<OfflineExclusiveRun<T>> {
    if (this.flushPartitions.has(partitionKey)) return { acquired: false };
    this.flushPartitions.add(partitionKey);
    try {
      return { acquired: true, value: await operation() };
    } finally {
      this.flushPartitions.delete(partitionKey);
    }
  }
}

export function assertOfflinePartitionKey(value: string): string {
  const normalized = value.trim();
  if (
    normalized.length < 8 ||
    normalized.length > 128 ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(normalized)
  ) {
    throw new TypeError(
      "partitionKey debe ser un identificador opaco de 8 a 128 caracteres.",
    );
  }
  return normalized;
}

function record(value: unknown): Record<string, unknown> {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    throw new TypeError("El comando offline recuperado no es un objeto.");
  }
  return value as Record<string, unknown>;
}

function exactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
  label: string,
): void {
  const actual = Object.keys(value).sort();
  const allowed = [...expected].sort();
  if (JSON.stringify(actual) !== JSON.stringify(allowed)) {
    throw new TypeError(`${label} contiene campos faltantes o no permitidos.`);
  }
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`${label} debe ser texto no vacío.`);
  }
  return value;
}

function requiredNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${label} debe ser un número finito.`);
  }
  return value;
}

function isoTimestamp(value: unknown, label: string): string {
  const timestamp = requiredString(value, label);
  if (
    !Number.isFinite(Date.parse(timestamp)) ||
    new Date(timestamp).toISOString() !== timestamp
  ) {
    throw new TypeError(`${label} debe usar el formato ISO UTC canónico.`);
  }
  return timestamp;
}

function currency(value: unknown) {
  const code = requiredString(value, "currency");
  if (!["PEN", "COP", "USD", "CLP", "MXN"].includes(code)) {
    throw new TypeError("currency no pertenece al contrato.");
  }
  return code as CreateInvoiceInput["currency"];
}

function recoveredDraft(
  value: Record<string, unknown>,
): OfflineCommandDraft {
  const kind = requiredString(value.kind, "kind");
  const idempotencyKey = assertIdempotencyKey(
    requiredString(value.idempotencyKey, "idempotencyKey"),
  );
  const input = record(value.input);
  if (kind === "createInvoice") {
    exactKeys(
      input,
      ["clientId", "number", "issuedAt", "dueAt", "currency", "amount"],
      "input",
    );
    return {
      kind,
      idempotencyKey,
      input: {
        clientId: requiredString(input.clientId, "clientId"),
        number: requiredString(input.number, "number"),
        issuedAt: requiredString(input.issuedAt, "issuedAt"),
        dueAt: requiredString(input.dueAt, "dueAt"),
        currency: currency(input.currency),
        amount: requiredNumber(input.amount, "amount"),
      },
    };
  }
  if (kind === "registerPayment") {
    const keys = Object.keys(input);
    if (
      !keys.every((key) =>
        ["invoiceId", "amount", "currency", "method", "reference"].includes(key)
      ) ||
      !["invoiceId", "amount", "currency", "method"].every((key) =>
        keys.includes(key)
      )
    ) {
      throw new TypeError("input contiene campos faltantes o no permitidos.");
    }
    const method = requiredString(input.method, "method");
    if (!["transfer", "yape", "plin", "cash", "check"].includes(method)) {
      throw new TypeError("method no pertenece al contrato.");
    }
    return {
      kind,
      idempotencyKey,
      input: {
        invoiceId: requiredString(input.invoiceId, "invoiceId"),
        amount: requiredNumber(input.amount, "amount"),
        currency: currency(input.currency),
        method: method as RegisterPaymentInput["method"],
        ...(input.reference === undefined
          ? {}
          : { reference: requiredString(input.reference, "reference") }),
      },
    };
  }
  if (kind === "registerPromise") {
    const keys = Object.keys(input);
    if (
      !keys.every((key) =>
        [
          "invoiceId",
          "promisedFor",
          "promisedAmount",
          "currency",
          "note",
        ].includes(key)
      ) ||
      !["invoiceId", "promisedFor", "promisedAmount", "currency"].every(
        (key) => keys.includes(key),
      )
    ) {
      throw new TypeError("input contiene campos faltantes o no permitidos.");
    }
    return {
      kind,
      idempotencyKey,
      input: {
        invoiceId: requiredString(input.invoiceId, "invoiceId"),
        promisedFor: requiredString(input.promisedFor, "promisedFor"),
        promisedAmount: requiredNumber(
          input.promisedAmount,
          "promisedAmount",
        ),
        currency: currency(input.currency),
        ...(input.note === undefined
          ? {}
          : { note: requiredString(input.note, "note") }),
      },
    };
  }
  if (kind === "evaluateCredit") {
    exactKeys(
      input,
      ["clientId", "requestedAmount", "currency"],
      "input",
    );
    return {
      kind,
      idempotencyKey,
      input: {
        clientId: requiredString(input.clientId, "clientId"),
        requestedAmount: requiredNumber(
          input.requestedAmount,
          "requestedAmount",
        ),
        currency: currency(input.currency),
      },
    };
  }
  throw new TypeError("kind no pertenece al contrato offline.");
}

export function parseQueuedCommand(
  value: unknown,
  expectedPartitionKey?: string,
  expectedIdempotencyKey?: string,
): QueuedCommand {
  const item = record(value);
  exactKeys(
    item,
    [
      "kind",
      "idempotencyKey",
      "input",
      "partitionKey",
      "status",
      "createdAt",
      "updatedAt",
      "attempts",
      "nextAttemptAt",
      "lastFailureCode",
    ],
    "command",
  );
  const draft = recoveredDraft(item);
  const partitionKey = assertOfflinePartitionKey(
    requiredString(item.partitionKey, "partitionKey"),
  );
  const status = requiredString(item.status, "status");
  if (
    ![
      "pending",
      "awaiting_authentication",
      "awaiting_mfa",
      "terminal_failure",
    ].includes(status)
  ) {
    throw new TypeError("status no pertenece al contrato offline.");
  }
  if (
    typeof item.attempts !== "number" ||
    !Number.isSafeInteger(item.attempts) ||
    (item.attempts as number) < 0
  ) {
    throw new TypeError("attempts debe ser un entero no negativo.");
  }
  const nextAttemptAt = item.nextAttemptAt === null
    ? null
    : isoTimestamp(item.nextAttemptAt, "nextAttemptAt");
  const lastFailureCode = item.lastFailureCode === null
    ? null
    : requiredString(item.lastFailureCode, "lastFailureCode");
  if (
    (expectedPartitionKey !== undefined &&
      partitionKey !== assertOfflinePartitionKey(expectedPartitionKey)) ||
    (expectedIdempotencyKey !== undefined &&
      draft.idempotencyKey !== assertIdempotencyKey(expectedIdempotencyKey))
  ) {
    throw new TypeError("La identidad del comando offline no coincide.");
  }
  return {
    ...draft,
    partitionKey,
    status: status as OfflineCommandStatus,
    createdAt: isoTimestamp(item.createdAt, "createdAt"),
    updatedAt: isoTimestamp(item.updatedAt, "updatedAt"),
    attempts: item.attempts as number,
    nextAttemptAt,
    lastFailureCode,
  };
}

function sanitizeDraft(draft: OfflineCommandDraft): OfflineCommandDraft {
  const idempotencyKey = assertIdempotencyKey(draft.idempotencyKey);
  if (draft.kind === "createInvoice") {
    return {
      kind: draft.kind,
      idempotencyKey,
      input: {
        clientId: draft.input.clientId,
        number: draft.input.number,
        issuedAt: draft.input.issuedAt,
        dueAt: draft.input.dueAt,
        currency: draft.input.currency,
        amount: draft.input.amount,
      },
    };
  }
  if (draft.kind === "registerPayment") {
    return {
      kind: draft.kind,
      idempotencyKey,
      input: {
        invoiceId: draft.input.invoiceId,
        amount: draft.input.amount,
        currency: draft.input.currency,
        method: draft.input.method,
        ...(draft.input.reference === undefined
          ? {}
          : { reference: draft.input.reference }),
      },
    };
  }
  if (draft.kind === "registerPromise") {
    return {
      kind: draft.kind,
      idempotencyKey,
      input: {
        invoiceId: draft.input.invoiceId,
        promisedFor: draft.input.promisedFor,
        promisedAmount: draft.input.promisedAmount,
        currency: draft.input.currency,
        ...(draft.input.note === undefined ? {} : { note: draft.input.note }),
      },
    };
  }
  return {
    kind: draft.kind,
    idempotencyKey,
    input: {
      clientId: draft.input.clientId,
      requestedAmount: draft.input.requestedAmount,
      currency: draft.input.currency,
    },
  };
}

function sameCommand(
  queued: QueuedCommand,
  draft: OfflineCommandDraft,
): boolean {
  return queued.kind === draft.kind &&
    JSON.stringify(queued.input) === JSON.stringify(draft.input);
}

function nextAttempt(attempts: number, now: Date): string {
  const delay = Math.min(2 ** Math.max(0, attempts - 1) * 1_000, 1_800_000);
  return new Date(now.getTime() + delay).toISOString();
}

export class OfflineCommandQueue {
  private readonly client: CobraClaroClient;
  private readonly store: OfflineCommandStore;
  private readonly partitionKey: string;
  private readonly clock: () => Date;
  private readonly maximumAttempts: number;
  private readonly maximumBatchSize: number;
  private running: Promise<OfflineFlushResult> | null = null;

  constructor(options: OfflineCommandQueueOptions) {
    if (
      !Number.isSafeInteger(options.maximumAttempts ?? 8) ||
      (options.maximumAttempts ?? 8) < 1 ||
      (options.maximumAttempts ?? 8) > 20
    ) {
      throw new TypeError("maximumAttempts debe estar entre 1 y 20.");
    }
    if (
      !Number.isSafeInteger(options.maximumBatchSize ?? 50) ||
      (options.maximumBatchSize ?? 50) < 1 ||
      (options.maximumBatchSize ?? 50) > 100
    ) {
      throw new TypeError("maximumBatchSize debe estar entre 1 y 100.");
    }
    this.client = options.client;
    this.store = options.store;
    this.partitionKey = assertOfflinePartitionKey(options.partitionKey);
    this.clock = options.now ?? (() => new Date());
    this.maximumAttempts = options.maximumAttempts ?? 8;
    this.maximumBatchSize = options.maximumBatchSize ?? 50;
  }

  async enqueue(draftValue: OfflineCommandDraft): Promise<QueuedCommand> {
    const draft = sanitizeDraft(draftValue);
    const existing = await this.store.get(
      this.partitionKey,
      draft.idempotencyKey,
    );
    if (existing) {
      if (!sameCommand(existing, draft)) {
        throw new CobraClaroApiError(
          409,
          "local_idempotency_conflict",
          "La clave idempotente ya identifica otro comando local.",
          null,
          false,
        );
      }
      return existing;
    }
    const timestamp = this.clock().toISOString();
    const command = {
      ...draft,
      partitionKey: this.partitionKey,
      status: "pending" as const,
      createdAt: timestamp,
      updatedAt: timestamp,
      attempts: 0,
      nextAttemptAt: null,
      lastFailureCode: null,
    } as QueuedCommand;
    if (!(await this.store.insertIfAbsent(command))) {
      const concurrent = await this.store.get(
        this.partitionKey,
        draft.idempotencyKey,
      );
      if (concurrent && sameCommand(concurrent, draft)) return concurrent;
      throw new CobraClaroApiError(
        409,
        "local_idempotency_conflict",
        "La clave idempotente ya identifica otro comando local.",
        null,
        false,
      );
    }
    return clone(command);
  }

  list(): Promise<QueuedCommand[]> {
    return this.store.list(this.partitionKey);
  }

  discard(idempotencyKey: string): Promise<void> {
    return this.store.remove(
      this.partitionKey,
      assertIdempotencyKey(idempotencyKey),
    );
  }

  flush(signal?: AbortSignal): Promise<OfflineFlushResult> {
    if (this.running) return this.running;
    this.running = this.executeFlush(signal).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async execute(command: QueuedCommand, signal?: AbortSignal) {
    const options = { idempotencyKey: command.idempotencyKey, signal };
    if (command.kind === "createInvoice") {
      return this.client.createInvoice(command.input, options);
    }
    if (command.kind === "registerPayment") {
      return this.client.registerPayment(command.input, options);
    }
    if (command.kind === "registerPromise") {
      return this.client.registerPromise(command.input, options);
    }
    return this.client.evaluateCredit(command.input, options);
  }

  private async update(
    command: QueuedCommand,
    values: Partial<QueuedCommand>,
  ) {
    const updated = {
      ...command,
      ...values,
      updatedAt: this.clock().toISOString(),
    } as QueuedCommand;
    await this.store.replace(updated);
  }

  private async executeFlush(
    signal?: AbortSignal,
  ): Promise<OfflineFlushResult> {
    const exclusive = await this.store.runExclusiveFlush(
      this.partitionKey,
      () => this.executeExclusiveFlush(signal),
    );
    if (!exclusive.acquired) {
      return {
        inspected: 0,
        succeeded: 0,
        deferred: 0,
        terminalFailed: 0,
        blockedBy: "concurrent_flush",
      };
    }
    return exclusive.value;
  }

  private async executeExclusiveFlush(
    signal?: AbortSignal,
  ): Promise<OfflineFlushResult> {
    const report: OfflineFlushResult = {
      inspected: 0,
      succeeded: 0,
      deferred: 0,
      terminalFailed: 0,
      blockedBy: null,
    };
    const now = this.clock();
    const commands = (await this.store.list(this.partitionKey))
      .filter((command) => command.status !== "terminal_failure")
      .filter(
        (command) =>
          command.nextAttemptAt === null ||
          Date.parse(command.nextAttemptAt) <= now.getTime(),
      )
      .sort(
        (left, right) =>
          left.createdAt.localeCompare(right.createdAt) ||
          left.idempotencyKey.localeCompare(right.idempotencyKey),
      )
      .slice(0, this.maximumBatchSize);

    for (const command of commands) {
      if (signal?.aborted) break;
      report.inspected += 1;
      try {
        await this.execute(command, signal);
        await this.store.remove(this.partitionKey, command.idempotencyKey);
        report.succeeded += 1;
      } catch (error) {
        if (signal?.aborted) break;
        if (error instanceof CobraClaroApiError) {
          if (["session_required", "invalid_session"].includes(error.code)) {
            await this.update(command, {
              status: "awaiting_authentication",
              lastFailureCode: error.code,
            });
            report.blockedBy = "authentication";
            report.deferred += 1;
            break;
          }
          if (error.code === "mfa_required") {
            await this.update(command, {
              status: "awaiting_mfa",
              lastFailureCode: error.code,
            });
            report.blockedBy = "mfa";
            report.deferred += 1;
            break;
          }
          if (!error.retriable) {
            await this.update(command, {
              status: "terminal_failure",
              attempts: command.attempts + 1,
              nextAttemptAt: null,
              lastFailureCode: error.code,
            });
            report.terminalFailed += 1;
            continue;
          }
        } else if (error instanceof CobraClaroProtocolError) {
          await this.update(command, {
            status: "terminal_failure",
            attempts: command.attempts + 1,
            nextAttemptAt: null,
            lastFailureCode: "protocol_error",
          });
          report.terminalFailed += 1;
          continue;
        } else if (!(error instanceof CobraClaroNetworkError)) {
          throw error;
        } else if (!error.retriable) {
          break;
        }

        const attempts = command.attempts + 1;
        if (attempts >= this.maximumAttempts) {
          await this.update(command, {
            status: "terminal_failure",
            attempts,
            nextAttemptAt: null,
            lastFailureCode: "retry_exhausted",
          });
          report.terminalFailed += 1;
        } else {
          await this.update(command, {
            status: "pending",
            attempts,
            nextAttemptAt: nextAttempt(attempts, now),
            lastFailureCode: "temporary_failure",
          });
          report.deferred += 1;
        }
      }
    }
    return report;
  }
}
