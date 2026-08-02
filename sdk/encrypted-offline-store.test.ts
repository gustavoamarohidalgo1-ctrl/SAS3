import { describe, expect, it, vi } from "vitest";
import {
  CobraClaroClient,
  EncryptedOfflineCommandStore,
  EncryptedOfflineStoreError,
  MemoryEncryptedRecordStore,
  OfflineCommandQueue,
  type FetchTransport,
  type OfflineCommandCipher,
  type QueuedCommand,
} from "./index";
import { verifyOfflineCommandStoreConformance } from "./conformance";

const encoder = new TextEncoder();
const partitionA = "encrypted-session-partition-a-001";
const partitionB = "encrypted-session-partition-b-001";
const commandKey = "encrypted-payment-command-001";

class TestAesGcmCipher implements OfflineCommandCipher {
  private readonly key = crypto.subtle.importKey(
    "raw",
    new Uint8Array(32).fill(17),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );

  async seal(plaintext: Uint8Array, authenticatedContext: string) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv,
        additionalData: encoder.encode(authenticatedContext),
      },
      await this.key,
      plaintext,
    );
    const result = new Uint8Array(iv.length + encrypted.byteLength);
    result.set(iv);
    result.set(new Uint8Array(encrypted), iv.length);
    return result;
  }

  async open(ciphertext: Uint8Array, authenticatedContext: string) {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv: ciphertext.slice(0, 12),
          additionalData: encoder.encode(authenticatedContext),
        },
        await this.key,
        ciphertext.slice(12),
      ),
    );
  }
}

function queued(
  partitionKey = partitionA,
  idempotencyKey = commandKey,
): QueuedCommand {
  return {
    kind: "registerPayment",
    partitionKey,
    idempotencyKey,
    input: {
      invoiceId: "invoice-sensitive-999",
      amount: 1234.56,
      currency: "PEN",
      method: "transfer",
    },
    status: "pending",
    createdAt: "2026-07-27T12:00:00.000Z",
    updatedAt: "2026-07-27T12:00:00.000Z",
    attempts: 0,
    nextAttemptAt: null,
    lastFailureCode: null,
  };
}

function context(partitionKey: string, idempotencyKey: string) {
  return `cobraclaro.offline-command.v1:${partitionKey.length}:${partitionKey}:${idempotencyKey}`;
}

describe("encrypted offline command store", () => {
  it("persiste únicamente ciphertext y permite reabrirlo desde otro handle", async () => {
    const records = new MemoryEncryptedRecordStore();
    const cipher = new TestAesGcmCipher();
    const first = new EncryptedOfflineCommandStore(records, cipher);
    const second = new EncryptedOfflineCommandStore(records, cipher);

    expect(await first.insertIfAbsent(queued())).toBe(true);
    const raw = await records.get(partitionA, commandKey);
    expect(raw).not.toBeNull();
    const storageText = new TextDecoder().decode(raw!);
    expect(storageText).not.toContain("invoice-sensitive-999");
    expect(storageText).not.toContain("1234.56");
    expect(await second.get(partitionA, commandKey)).toEqual(queued());
  });

  it("sobrescribe el buffer de texto claro entregado al cipher", async () => {
    let observed: Uint8Array | undefined;
    const cipher: OfflineCommandCipher = {
      async seal(plaintext) {
        observed = plaintext;
        return new Uint8Array([1, 2, 3]);
      },
      async open() {
        throw new Error("not used");
      },
    };
    const store = new EncryptedOfflineCommandStore(
      new MemoryEncryptedRecordStore(),
      cipher,
    );

    await store.insertIfAbsent(queued());
    expect(observed).toBeDefined();
    expect(observed?.every((byte) => byte === 0)).toBe(true);
  });

  it("rechaza ciphertext movido a otra partición o identidad", async () => {
    const records = new MemoryEncryptedRecordStore();
    const store = new EncryptedOfflineCommandStore(
      records,
      new TestAesGcmCipher(),
    );
    await store.insertIfAbsent(queued());
    const raw = await records.get(partitionA, commandKey);
    await records.insertIfAbsent(partitionB, commandKey, raw!);

    await expect(store.get(partitionB, commandKey)).rejects.toMatchObject({
      code: "cipher_operation_failed",
    });
  });

  it("detecta manipulación antes de ejecutar una solicitud", async () => {
    const records = new MemoryEncryptedRecordStore();
    const store = new EncryptedOfflineCommandStore(
      records,
      new TestAesGcmCipher(),
    );
    await store.insertIfAbsent(queued());
    const raw = await records.get(partitionA, commandKey);
    raw![raw!.length - 1] ^= 1;
    await records.replace(partitionA, commandKey, raw!);
    const fetch = vi.fn<FetchTransport>();
    const queue = new OfflineCommandQueue({
      client: new CobraClaroClient({
        functionsBaseUrl: "https://south.example/functions/v1",
        getAccessToken: () => "jwt",
        fetch,
      }),
      store,
      partitionKey: partitionA,
    });

    await expect(queue.flush()).rejects.toBeInstanceOf(
      EncryptedOfflineStoreError,
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rechaza una carga descifrable con campos inyectados", async () => {
    const records = new MemoryEncryptedRecordStore();
    const cipher = new TestAesGcmCipher();
    const store = new EncryptedOfflineCommandStore(records, cipher);
    const invalid = {
      ...queued(),
      input: { ...queued().input, tenantSelector: "forbidden" },
    };
    const ciphertext = await cipher.seal(
      encoder.encode(JSON.stringify(invalid)),
      context(partitionA, commandKey),
    );
    await records.insertIfAbsent(partitionA, commandKey, ciphertext);

    await expect(store.get(partitionA, commandKey)).rejects.toMatchObject({
      code: "recovered_command_invalid",
    });
  });

  it("conserva atomicidad, aislamiento y exclusión entre handles", async () => {
    const records = new MemoryEncryptedRecordStore();
    const cipher = new TestAesGcmCipher();
    const report = await verifyOfflineCommandStoreConformance({
      primary: new EncryptedOfflineCommandStore(records, cipher),
      secondary: new EncryptedOfflineCommandStore(records, cipher),
      namespace: "encrypted-conformance",
    });

    expect(report).toEqual({
      status: "passed",
      checksPassed: report.checksTotal,
      checksTotal: report.checksTotal,
      failures: [],
    });
  });
});
