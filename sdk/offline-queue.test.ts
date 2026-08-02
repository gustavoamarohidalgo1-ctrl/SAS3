import { describe, expect, it, vi } from "vitest";
import {
  CobraClaroApiError,
  CobraClaroClient,
  MemoryOfflineCommandStore,
  OfflineCommandQueue,
  type FetchTransport,
} from "./index";

const success = () =>
  new Response(
    JSON.stringify({
      apiVersion: "2026-07-27",
      requestId: "request-1",
      data: { paymentId: "payment-1", eventId: "event-1" },
    }),
    { status: 201 },
  );

const apiError = (status: number, code: string) =>
  new Response(
    JSON.stringify({
      apiVersion: "2026-07-27",
      requestId: "request-error",
      error: { code, message: "Mensaje público." },
    }),
    { status },
  );

function setup(
  fetch: FetchTransport,
  token: () => string | null = () => "jwt",
  maximumAttempts = 8,
  partitionKey = "session-partition-001",
) {
  let now = new Date("2026-07-27T12:00:00.000Z");
  const store = new MemoryOfflineCommandStore();
  const client = new CobraClaroClient({
    functionsBaseUrl: "https://project.supabase.co/functions/v1",
    getAccessToken: token,
    fetch,
  });
  const queue = new OfflineCommandQueue({
    client,
    store,
    partitionKey,
    now: () => now,
    maximumAttempts,
  });
  return {
    queue,
    store,
    advance(milliseconds: number) {
      now = new Date(now.getTime() + milliseconds);
    },
  };
}

const payment = (
  idempotencyKey = "offline-payment-001",
  amount = 100,
) => ({
  kind: "registerPayment" as const,
  idempotencyKey,
  input: {
    invoiceId: "invoice-1",
    amount,
    currency: "PEN" as const,
    method: "transfer" as const,
  },
});

describe("offline command queue", () => {
  it("encola de forma idempotente y rechaza otra carga con la misma clave", async () => {
    const { queue, store } = setup(vi.fn<FetchTransport>());
    const draft = {
      ...payment(),
      input: {
        ...payment().input,
        organizationId: "must-not-persist",
      },
    };
    await queue.enqueue(draft);
    await queue.enqueue(draft);
    expect(await store.list("session-partition-001")).toHaveLength(1);
    expect((await store.list("session-partition-001"))[0].input).not
      .toHaveProperty("organizationId");

    await expect(queue.enqueue(payment("offline-payment-001", 200))).rejects
      .toEqual(
        expect.objectContaining<CobraClaroApiError>({
          code: "local_idempotency_conflict",
          retriable: false,
        }),
      );
  });

  it("reintenta un fallo de red con la misma identidad y backoff", async () => {
    const fetch = vi.fn<FetchTransport>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(success());
    const { queue, store, advance } = setup(fetch);
    await queue.enqueue(payment());

    await expect(queue.flush()).resolves.toMatchObject({
      inspected: 1,
      deferred: 1,
    });
    expect(
      await store.get("session-partition-001", "offline-payment-001"),
    ).toMatchObject({
      status: "pending",
      attempts: 1,
      nextAttemptAt: "2026-07-27T12:00:01.000Z",
    });
    await expect(queue.flush()).resolves.toMatchObject({ inspected: 0 });
    advance(1_000);
    await expect(queue.flush()).resolves.toMatchObject({
      succeeded: 1,
    });
    expect(await store.list("session-partition-001")).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls.map((call) =>
      (call[1]?.headers as Record<string, string>)["Idempotency-Key"]
    )).toEqual(["offline-payment-001", "offline-payment-001"]);
  });

  it("pausa toda la cola hasta recuperar autenticación", async () => {
    let token: string | null = null;
    const fetch = vi.fn<FetchTransport>().mockImplementation(
      async () => success(),
    );
    const { queue, store } = setup(fetch, () => token);
    await queue.enqueue(payment("offline-payment-001"));
    await queue.enqueue(payment("offline-payment-002"));

    await expect(queue.flush()).resolves.toMatchObject({
      inspected: 1,
      blockedBy: "authentication",
      deferred: 1,
    });
    expect(
      await store.get("session-partition-001", "offline-payment-001"),
    ).toMatchObject({
      status: "awaiting_authentication",
      attempts: 0,
    });
    expect(
      await store.get("session-partition-001", "offline-payment-002"),
    ).toMatchObject({
      status: "pending",
    });

    token = "renewed-jwt";
    await expect(queue.flush()).resolves.toMatchObject({
      inspected: 2,
      succeeded: 2,
      blockedBy: null,
    });
  });

  it("conserva el comando al requerir MFA y lo reanuda después", async () => {
    const fetch = vi.fn<FetchTransport>()
      .mockResolvedValueOnce(apiError(403, "mfa_required"))
      .mockResolvedValueOnce(success());
    const { queue, store } = setup(fetch);
    await queue.enqueue(payment());

    await expect(queue.flush()).resolves.toMatchObject({
      blockedBy: "mfa",
      deferred: 1,
    });
    expect(
      await store.get("session-partition-001", "offline-payment-001"),
    ).toMatchObject({
      status: "awaiting_mfa",
      attempts: 0,
      lastFailureCode: "mfa_required",
    });
    await expect(queue.flush()).resolves.toMatchObject({ succeeded: 1 });
  });

  it("retiene un rechazo financiero como fallo terminal revisable", async () => {
    const fetch = vi.fn<FetchTransport>().mockResolvedValue(
      apiError(422, "command_rejected"),
    );
    const { queue, store } = setup(fetch);
    await queue.enqueue(payment());
    await expect(queue.flush()).resolves.toMatchObject({
      terminalFailed: 1,
    });
    expect(
      await store.get("session-partition-001", "offline-payment-001"),
    ).toMatchObject({
      status: "terminal_failure",
      attempts: 1,
      lastFailureCode: "command_rejected",
    });
    await expect(queue.flush()).resolves.toMatchObject({ inspected: 0 });
    expect(fetch).toHaveBeenCalledTimes(1);
    await queue.discard("offline-payment-001");
    expect(await store.list("session-partition-001")).toEqual([]);
  });

  it("termina después del máximo de reintentos temporales", async () => {
    const fetch = vi.fn<FetchTransport>().mockRejectedValue(
      new Error("offline"),
    );
    const { queue, store, advance } = setup(fetch, () => "jwt", 2);
    await queue.enqueue(payment());
    await queue.flush();
    advance(1_000);
    await queue.flush();
    expect(
      await store.get("session-partition-001", "offline-payment-001"),
    ).toMatchObject({
      status: "terminal_failure",
      attempts: 2,
      lastFailureCode: "retry_exhausted",
    });
  });

  it("deduplica flush concurrentes dentro del proceso", async () => {
    let resolveResponse: ((value: Response) => void) | undefined;
    const fetch = vi.fn<FetchTransport>().mockImplementation(
      () => new Promise<Response>((resolve) => {
        resolveResponse = resolve;
      }),
    );
    const { queue } = setup(fetch);
    await queue.enqueue(payment());
    const first = queue.flush();
    const second = queue.flush();
    expect(first).toBe(second);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    resolveResponse?.(success());
    await expect(first).resolves.toMatchObject({ succeeded: 1 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("excluye flushes de dos procesos sobre la misma partición", async () => {
    let resolveResponse: ((value: Response) => void) | undefined;
    const fetch = vi.fn<FetchTransport>().mockImplementation(
      () => new Promise<Response>((resolve) => {
        resolveResponse = resolve;
      }),
    );
    const store = new MemoryOfflineCommandStore();
    const client = new CobraClaroClient({
      functionsBaseUrl: "https://project.supabase.co/functions/v1",
      getAccessToken: () => "jwt",
      fetch,
    });
    const first = new OfflineCommandQueue({
      client,
      store,
      partitionKey: "session-partition-001",
    });
    const background = new OfflineCommandQueue({
      client,
      store,
      partitionKey: "session-partition-001",
    });
    await first.enqueue(payment());
    const active = first.flush();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await expect(background.flush()).resolves.toMatchObject({
      inspected: 0,
      blockedBy: "concurrent_flush",
    });
    resolveResponse?.(success());
    await expect(active).resolves.toMatchObject({ succeeded: 1 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("resuelve una inserción simultánea mediante compare-and-set", async () => {
    const fetch = vi.fn<FetchTransport>();
    const store = new MemoryOfflineCommandStore();
    const client = new CobraClaroClient({
      functionsBaseUrl: "https://project.supabase.co/functions/v1",
      getAccessToken: () => "jwt",
      fetch,
    });
    const first = new OfflineCommandQueue({
      client,
      store,
      partitionKey: "session-partition-001",
    });
    const background = new OfflineCommandQueue({
      client,
      store,
      partitionKey: "session-partition-001",
    });
    await expect(
      Promise.all([first.enqueue(payment()), background.enqueue(payment())]),
    ).resolves.toHaveLength(2);
    expect(await first.list()).toHaveLength(1);
  });

  it("libera la exclusión aunque el adaptador falle", async () => {
    let failOnce = true;
    class FailingStore extends MemoryOfflineCommandStore {
      override async list(partitionKey: string) {
        if (failOnce) {
          failOnce = false;
          throw new Error("storage unavailable");
        }
        return super.list(partitionKey);
      }
    }
    const fetch = vi.fn<FetchTransport>().mockImplementation(
      async () => success(),
    );
    const store = new FailingStore();
    const client = new CobraClaroClient({
      functionsBaseUrl: "https://project.supabase.co/functions/v1",
      getAccessToken: () => "jwt",
      fetch,
    });
    const queue = new OfflineCommandQueue({
      client,
      store,
      partitionKey: "session-partition-001",
    });
    await queue.enqueue(payment());

    await expect(queue.flush()).rejects.toThrow("storage unavailable");
    await expect(queue.flush()).resolves.toMatchObject({
      succeeded: 1,
      blockedBy: null,
    });
  });

  it("aísla comandos de sesiones distintas en un dispositivo compartido", async () => {
    const fetch = vi.fn<FetchTransport>().mockResolvedValue(success());
    const store = new MemoryOfflineCommandStore();
    const client = new CobraClaroClient({
      functionsBaseUrl: "https://project.supabase.co/functions/v1",
      getAccessToken: () => "jwt",
      fetch,
    });
    const first = new OfflineCommandQueue({
      client,
      store,
      partitionKey: "session-partition-001",
    });
    const second = new OfflineCommandQueue({
      client,
      store,
      partitionKey: "session-partition-002",
    });
    await first.enqueue(payment("offline-payment-001"));
    await second.enqueue(payment("offline-payment-001", 200));

    expect(await first.list()).toHaveLength(1);
    expect(await second.list()).toHaveLength(1);
    await first.flush();
    expect(await first.list()).toEqual([]);
    expect(await second.list()).toMatchObject([{ input: { amount: 200 } }]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
