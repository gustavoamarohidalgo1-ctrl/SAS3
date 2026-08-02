import {
  assertOfflinePartitionKey,
  parseQueuedCommand,
  type OfflineCommandStore,
  type OfflineExclusiveRun,
  type QueuedCommand,
} from "./offline-queue";
import { assertIdempotencyKey } from "./client";

export interface OfflineCommandCipher {
  seal(plaintext: Uint8Array, authenticatedContext: string): Promise<Uint8Array>;
  open(ciphertext: Uint8Array, authenticatedContext: string): Promise<Uint8Array>;
}

export interface AtomicEncryptedRecordStore {
  get(partitionKey: string, recordKey: string): Promise<Uint8Array | null>;
  listKeys(partitionKey: string): Promise<string[]>;
  insertIfAbsent(
    partitionKey: string,
    recordKey: string,
    ciphertext: Uint8Array,
  ): Promise<boolean>;
  replace(
    partitionKey: string,
    recordKey: string,
    ciphertext: Uint8Array,
  ): Promise<boolean>;
  remove(partitionKey: string, recordKey: string): Promise<void>;
  runExclusiveFlush<T>(
    partitionKey: string,
    operation: () => Promise<T>,
  ): Promise<OfflineExclusiveRun<T>>;
}

export type EncryptedOfflineStoreErrorCode =
  | "cipher_operation_failed"
  | "recovered_command_invalid";

export class EncryptedOfflineStoreError extends Error {
  constructor(
    public readonly code: EncryptedOfflineStoreErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "EncryptedOfflineStoreError";
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

function copy(value: Uint8Array): Uint8Array {
  return value.slice();
}

function context(partitionKey: string, recordKey: string): string {
  return `cobraclaro.offline-command.v1:${partitionKey.length}:${partitionKey}:${recordKey}`;
}

export class EncryptedOfflineCommandStore implements OfflineCommandStore {
  constructor(
    private readonly records: AtomicEncryptedRecordStore,
    private readonly cipher: OfflineCommandCipher,
  ) {}

  async get(partitionKey: string, idempotencyKey: string) {
    const partition = assertOfflinePartitionKey(partitionKey);
    const key = assertIdempotencyKey(idempotencyKey);
    const ciphertext = await this.records.get(partition, key);
    return ciphertext === null
      ? null
      : this.decrypt(ciphertext, partition, key);
  }

  async list(partitionKey: string) {
    const partition = assertOfflinePartitionKey(partitionKey);
    const keys = await this.records.listKeys(partition);
    const commands = await Promise.all(
      keys.map(async (key) => {
        const normalizedKey = assertIdempotencyKey(key);
        const ciphertext = await this.records.get(partition, normalizedKey);
        if (ciphertext === null) {
          throw new EncryptedOfflineStoreError(
            "recovered_command_invalid",
            "Un registro offline desapareció durante una lectura consistente.",
          );
        }
        return this.decrypt(ciphertext, partition, normalizedKey);
      }),
    );
    return commands;
  }

  async insertIfAbsent(command: QueuedCommand) {
    const normalized = parseQueuedCommand(command);
    const ciphertext = await this.encrypt(normalized);
    return this.records.insertIfAbsent(
      normalized.partitionKey,
      normalized.idempotencyKey,
      ciphertext,
    );
  }

  async replace(command: QueuedCommand) {
    const normalized = parseQueuedCommand(command);
    const ciphertext = await this.encrypt(normalized);
    return this.records.replace(
      normalized.partitionKey,
      normalized.idempotencyKey,
      ciphertext,
    );
  }

  remove(partitionKey: string, idempotencyKey: string) {
    return this.records.remove(
      assertOfflinePartitionKey(partitionKey),
      assertIdempotencyKey(idempotencyKey),
    );
  }

  runExclusiveFlush<T>(
    partitionKey: string,
    operation: () => Promise<T>,
  ): Promise<OfflineExclusiveRun<T>> {
    return this.records.runExclusiveFlush(
      assertOfflinePartitionKey(partitionKey),
      operation,
    );
  }

  private async encrypt(command: QueuedCommand): Promise<Uint8Array> {
    const plaintext = encoder.encode(JSON.stringify(command));
    try {
      return copy(
        await this.cipher.seal(
          plaintext,
          context(command.partitionKey, command.idempotencyKey),
        ),
      );
    } catch (cause) {
      throw new EncryptedOfflineStoreError(
        "cipher_operation_failed",
        "No fue posible cifrar el comando offline.",
        { cause },
      );
    } finally {
      plaintext.fill(0);
    }
  }

  private async decrypt(
    ciphertext: Uint8Array,
    partitionKey: string,
    idempotencyKey: string,
  ): Promise<QueuedCommand> {
    let plaintext: Uint8Array;
    try {
      plaintext = await this.cipher.open(
        copy(ciphertext),
        context(partitionKey, idempotencyKey),
      );
    } catch (cause) {
      throw new EncryptedOfflineStoreError(
        "cipher_operation_failed",
        "La autenticidad del registro offline no pudo verificarse.",
        { cause },
      );
    }
    try {
      return parseQueuedCommand(
        JSON.parse(decoder.decode(plaintext)) as unknown,
        partitionKey,
        idempotencyKey,
      );
    } catch (cause) {
      throw new EncryptedOfflineStoreError(
        "recovered_command_invalid",
        "El registro offline descifrado no cumple el contrato.",
        { cause },
      );
    } finally {
      plaintext.fill(0);
    }
  }
}

export class MemoryEncryptedRecordStore implements AtomicEncryptedRecordStore {
  private readonly records = new Map<string, Uint8Array>();
  private readonly flushPartitions = new Set<string>();

  private key(partitionKey: string, recordKey: string): string {
    return JSON.stringify([partitionKey, recordKey]);
  }

  async get(partitionKey: string, recordKey: string) {
    const value = this.records.get(this.key(partitionKey, recordKey));
    return value ? copy(value) : null;
  }

  async listKeys(partitionKey: string) {
    const prefix = JSON.stringify([partitionKey]).slice(0, -1);
    return [...this.records.keys()]
      .filter((key) => key.startsWith(`${prefix},`))
      .map((key) => (JSON.parse(key) as [string, string])[1]);
  }

  async insertIfAbsent(
    partitionKey: string,
    recordKey: string,
    ciphertext: Uint8Array,
  ) {
    const key = this.key(partitionKey, recordKey);
    if (this.records.has(key)) return false;
    this.records.set(key, copy(ciphertext));
    return true;
  }

  async replace(
    partitionKey: string,
    recordKey: string,
    ciphertext: Uint8Array,
  ) {
    const key = this.key(partitionKey, recordKey);
    if (!this.records.has(key)) return false;
    this.records.set(key, copy(ciphertext));
    return true;
  }

  async remove(partitionKey: string, recordKey: string) {
    this.records.delete(this.key(partitionKey, recordKey));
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
