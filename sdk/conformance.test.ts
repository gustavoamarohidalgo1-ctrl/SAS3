import { describe, expect, it } from "vitest";
import {
  MemoryOfflineCommandStore,
  type OfflineCommandStore,
} from "./offline-queue";
import { verifyOfflineCommandStoreConformance } from "./conformance";

describe("offline store conformance kit", () => {
  it("certifica el store de referencia con siete garantías", async () => {
    const store = new MemoryOfflineCommandStore();
    await expect(
      verifyOfflineCommandStoreConformance({
        primary: store,
        secondary: store,
        namespace: "memory-conformance",
      }),
    ).resolves.toEqual({
      status: "passed",
      checksPassed: 7,
      checksTotal: 7,
      failures: [],
    });
  });

  it("detecta un adaptador que no comparte la exclusión", async () => {
    const primary = new MemoryOfflineCommandStore();
    const secondary = new MemoryOfflineCommandStore();
    await primary.insertIfAbsent({
      kind: "registerPayment",
      partitionKey: "unused-partition",
      idempotencyKey: "unused-command",
      input: {
        invoiceId: "unused",
        amount: 1,
        currency: "PEN",
        method: "cash",
      },
      status: "pending",
      createdAt: "2031-01-01T00:00:00.000Z",
      updatedAt: "2031-01-01T00:00:00.000Z",
      attempts: 0,
      nextAttemptAt: null,
      lastFailureCode: null,
    });

    const report = await verifyOfflineCommandStoreConformance({
      primary,
      secondary,
      namespace: "isolated-handles",
    });
    expect(report.status).toBe("failed");
    expect(report.failures.map(({ check }) => check)).toContain(
      "atomic_insert_if_absent",
    );
    expect(report.failures.map(({ check }) => check)).toContain(
      "cross_process_exclusive_flush",
    );
  });

  it("detecta lecturas que filtran datos entre particiones", async () => {
    const delegate = new MemoryOfflineCommandStore();
    const leaky: OfflineCommandStore = {
      get: (_partition, key) =>
        delegate.get("leaky-conformance.session-a", key),
      list: (partition) => delegate.list(partition),
      insertIfAbsent: (command) => delegate.insertIfAbsent(command),
      replace: (command) => delegate.replace(command),
      remove: (partition, key) => delegate.remove(partition, key),
      runExclusiveFlush: (partition, operation) =>
        delegate.runExclusiveFlush(partition, operation),
    };
    const report = await verifyOfflineCommandStoreConformance({
      primary: leaky,
      secondary: leaky,
      namespace: "leaky-conformance",
    });
    expect(report.status).toBe("failed");
    expect(report.failures.map(({ check }) => check)).toContain(
      "shared_visibility_and_partition_isolation",
    );
  });
});
