import type {
  OfflineCommandStore,
  QueuedCommand,
} from "./offline-queue";

export interface OfflineStoreConformanceOptions {
  primary: OfflineCommandStore;
  secondary: OfflineCommandStore;
  namespace: string;
  timeoutMilliseconds?: number;
}

export interface OfflineStoreConformanceFailure {
  check: string;
  message: string;
}

export interface OfflineStoreConformanceReport {
  status: "passed" | "failed";
  checksPassed: number;
  checksTotal: number;
  failures: OfflineStoreConformanceFailure[];
}

function assertNamespace(value: string): string {
  const normalized = value.trim();
  if (
    normalized.length < 8 ||
    normalized.length > 80 ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(normalized)
  ) {
    throw new TypeError(
      "namespace debe ser un identificador aislado de 8 a 80 caracteres.",
    );
  }
  return normalized;
}

function command(
  partitionKey: string,
  idempotencyKey: string,
  amount: number,
): QueuedCommand {
  return {
    kind: "registerPayment",
    partitionKey,
    idempotencyKey,
    input: {
      invoiceId: "invoice-conformance",
      amount,
      currency: "PEN",
      method: "transfer",
    },
    status: "pending",
    createdAt: "2031-01-01T00:00:00.000Z",
    updatedAt: "2031-01-01T00:00:00.000Z",
    attempts: 0,
    nextAttemptAt: null,
    lastFailureCode: null,
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function assert(condition: unknown, failure: string): asserts condition {
  if (!condition) throw new Error(failure);
}

async function within<T>(
  operation: Promise<T>,
  milliseconds: number,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`timeout después de ${milliseconds} ms`)),
          milliseconds,
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Ejecuta pruebas destructivas sobre un namespace exclusivamente reservado
 * para certificación. primary y secondary deben ser handles distintos sobre
 * el mismo almacenamiento físico.
 */
export async function verifyOfflineCommandStoreConformance(
  options: OfflineStoreConformanceOptions,
): Promise<OfflineStoreConformanceReport> {
  const namespace = assertNamespace(options.namespace);
  const timeout = options.timeoutMilliseconds ?? 2_000;
  if (!Number.isSafeInteger(timeout) || timeout < 100 || timeout > 30_000) {
    throw new TypeError(
      "timeoutMilliseconds debe estar entre 100 y 30000.",
    );
  }
  const partition = `${namespace}.session-a`;
  const otherPartition = `${namespace}.session-b`;
  const key = `${namespace}.command-001`;
  const missingKey = `${namespace}.missing-001`;
  const failures: OfflineStoreConformanceFailure[] = [];
  let checksPassed = 0;
  let checksTotal = 0;

  const check = async (name: string, operation: () => Promise<void>) => {
    checksTotal += 1;
    try {
      await within(operation(), timeout);
      checksPassed += 1;
    } catch (error) {
      failures.push({ check: name, message: message(error) });
    }
  };

  await Promise.all([
    options.primary.remove(partition, key),
    options.secondary.remove(partition, key),
    options.primary.remove(partition, missingKey),
  ]);

  try {
    await check("atomic_insert_if_absent", async () => {
      const results = await Promise.all([
        options.primary.insertIfAbsent(command(partition, key, 100)),
        options.secondary.insertIfAbsent(command(partition, key, 100)),
      ]);
      assert(
        results.filter(Boolean).length === 1,
        "exactamente una inserción concurrente debe ganar",
      );
    });

    await check("shared_visibility_and_partition_isolation", async () => {
      const visible = await options.secondary.get(partition, key);
      const leaked = await options.secondary.get(otherPartition, key);
      assert(
        visible?.kind === "registerPayment" &&
          visible.input.amount === 100,
        "el segundo handle no ve el dato",
      );
      assert(leaked === null, "un dato apareció en otra partición");
    });

    await check("defensive_reads", async () => {
      const first = await options.primary.get(partition, key);
      assert(
        first?.kind === "registerPayment",
        "no existe el comando de prueba",
      );
      first.input.amount = 999;
      const second = await options.primary.get(partition, key);
      assert(
        second?.kind === "registerPayment" &&
          second.input.amount === 100,
        "mutar una lectura alteró el almacenamiento sin replace",
      );
    });

    await check("compare_and_replace", async () => {
      const current = await options.secondary.get(partition, key);
      assert(current !== null, "no existe el comando para reemplazar");
      const replaced = await options.secondary.replace({
        ...current,
        attempts: 1,
      });
      const missing = await options.secondary.replace(
        command(partition, missingKey, 200),
      );
      const visible = await options.primary.get(partition, key);
      assert(replaced, "replace rechazó una fila existente");
      assert(!missing, "replace creó una fila ausente");
      assert(visible?.attempts === 1, "replace no fue visible entre handles");
    });

    await check("cross_process_exclusive_flush", async () => {
      let enter: (() => void) | undefined;
      let release: (() => void) | undefined;
      const entered = new Promise<void>((resolve) => {
        enter = resolve;
      });
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const active = options.primary.runExclusiveFlush(
        partition,
        async () => {
          enter?.();
          await gate;
          return "primary";
        },
      );
      await entered;
      const contentionWindow = Math.min(1_000, Math.max(100, timeout / 2));
      const [contenderOutcome, independentOutcome] = await Promise.allSettled([
        within(
          options.secondary.runExclusiveFlush(
            partition,
            async () => "secondary",
          ),
          contentionWindow,
        ),
        within(
          options.secondary.runExclusiveFlush(
            otherPartition,
            async () => "independent",
          ),
          contentionWindow,
        ),
      ]);
      release?.();
      const completed = await active;
      assert(
        contenderOutcome.status === "fulfilled",
        "la contención esperó en vez de responder sin adquirir",
      );
      assert(
        independentOutcome.status === "fulfilled",
        "una partición independiente quedó bloqueada",
      );
      const contender = contenderOutcome.value;
      const independent = independentOutcome.value;
      assert(!contender.acquired, "dos procesos adquirieron la misma partición");
      assert(
        independent.acquired && independent.value === "independent",
        "una partición bloqueó indebidamente a otra",
      );
      assert(
        completed.acquired && completed.value === "primary",
        "el propietario original no completó",
      );
    });

    await check("lease_release_after_failure", async () => {
      let rejected = false;
      try {
        await options.primary.runExclusiveFlush(partition, async () => {
          throw new Error("expected conformance failure");
        });
      } catch {
        rejected = true;
      }
      const recovered = await options.secondary.runExclusiveFlush(
        partition,
        async () => "recovered",
      );
      assert(rejected, "el error del callback fue ocultado");
      assert(
        recovered.acquired && recovered.value === "recovered",
        "la exclusión no fue liberada después del error",
      );
    });

    await check("remove_visibility", async () => {
      await options.secondary.remove(partition, key);
      assert(
        await options.primary.get(partition, key) === null,
        "remove no fue visible entre handles",
      );
    });
  } finally {
    await Promise.allSettled([
      options.primary.remove(partition, key),
      options.secondary.remove(partition, key),
      options.primary.remove(partition, missingKey),
    ]);
  }

  return {
    status: failures.length === 0 ? "passed" : "failed",
    checksPassed,
    checksTotal,
    failures,
  };
}
