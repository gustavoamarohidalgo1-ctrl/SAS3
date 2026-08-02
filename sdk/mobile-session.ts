import type { CobraClaroClient } from "./client";
import {
  OfflineCommandQueue,
  type OfflineCommandDraft,
  type OfflineCommandStore,
  type OfflineFlushResult,
  type QueuedCommand,
} from "./offline-queue";

export type MobileDataRegion = "south-america-west" | "north-america";

export interface MobileSessionDescriptor {
  partitionKey: string;
  dataRegion: MobileDataRegion;
}

export interface MobileSessionControllerOptions {
  client: CobraClaroClient;
  store: OfflineCommandStore;
  deploymentDataRegion: MobileDataRegion;
  now?: () => Date;
  maximumAttempts?: number;
  maximumBatchSize?: number;
}

export interface MobileSessionState {
  active: boolean;
  dataRegion: MobileDataRegion | null;
}

export class MobileSessionRequiredError extends Error {
  constructor() {
    super("Se requiere una sesión móvil activa.");
    this.name = "MobileSessionRequiredError";
  }
}

function assertPartitionKey(value: string): string {
  const normalized = value.trim();
  if (
    normalized.length < 16 ||
    normalized.length > 128 ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(normalized)
  ) {
    throw new TypeError(
      "partitionKey móvil debe ser opaca y tener entre 16 y 128 caracteres.",
    );
  }
  return normalized;
}

function assertDataRegion(value: string): MobileDataRegion {
  if (!["south-america-west", "north-america"].includes(value)) {
    throw new TypeError("La región móvil no pertenece al contrato.");
  }
  return value as MobileDataRegion;
}

export class MobileSessionController {
  private readonly client: CobraClaroClient;
  private readonly store: OfflineCommandStore;
  private readonly deploymentDataRegion: MobileDataRegion;
  private readonly queueOptions: Pick<
    MobileSessionControllerOptions,
    "now" | "maximumAttempts" | "maximumBatchSize"
  >;
  private queue: OfflineCommandQueue | null = null;
  private session: MobileSessionDescriptor | null = null;
  private readonly activeRequests = new Set<AbortController>();

  constructor(options: MobileSessionControllerOptions) {
    this.client = options.client;
    this.store = options.store;
    this.deploymentDataRegion = assertDataRegion(
      options.deploymentDataRegion,
    );
    this.queueOptions = {
      ...(options.now ? { now: options.now } : {}),
      ...(options.maximumAttempts === undefined
        ? {}
        : { maximumAttempts: options.maximumAttempts }),
      ...(options.maximumBatchSize === undefined
        ? {}
        : { maximumBatchSize: options.maximumBatchSize }),
    };
  }

  state(): MobileSessionState {
    return {
      active: this.session !== null,
      dataRegion: this.session?.dataRegion ?? null,
    };
  }

  activate(descriptor: MobileSessionDescriptor): MobileSessionState {
    const partitionKey = assertPartitionKey(descriptor.partitionKey);
    const dataRegion = assertDataRegion(descriptor.dataRegion);
    if (dataRegion !== this.deploymentDataRegion) {
      throw new TypeError(
        "La sesión no pertenece a la región de este deployment móvil.",
      );
    }
    this.abortActiveRequests();
    this.session = { partitionKey, dataRegion };
    this.queue = new OfflineCommandQueue({
      client: this.client,
      store: this.store,
      partitionKey,
      ...this.queueOptions,
    });
    return this.state();
  }

  deactivate(): MobileSessionState {
    this.abortActiveRequests();
    this.queue = null;
    this.session = null;
    return this.state();
  }

  enqueue(draft: OfflineCommandDraft): Promise<QueuedCommand> {
    return this.activeQueue().enqueue(draft);
  }

  pending(): Promise<QueuedCommand[]> {
    return this.activeQueue().list();
  }

  discard(idempotencyKey: string): Promise<void> {
    return this.activeQueue().discard(idempotencyKey);
  }

  async flush(): Promise<OfflineFlushResult> {
    const queue = this.activeQueue();
    const controller = new AbortController();
    this.activeRequests.add(controller);
    try {
      return await queue.flush(controller.signal);
    } finally {
      this.activeRequests.delete(controller);
    }
  }

  private activeQueue(): OfflineCommandQueue {
    if (!this.queue || !this.session) throw new MobileSessionRequiredError();
    return this.queue;
  }

  private abortActiveRequests(): void {
    for (const controller of this.activeRequests) controller.abort();
    this.activeRequests.clear();
  }
}
