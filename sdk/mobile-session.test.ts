import { describe, expect, it, vi } from "vitest";
import {
  CobraClaroClient,
  MemoryOfflineCommandStore,
  MobileSessionController,
  MobileSessionRequiredError,
  type FetchTransport,
} from "./index";

const partitionA = "opaque-session-partition-a-0001";
const partitionB = "opaque-session-partition-b-0001";
const payment = (key = "mobile-payment-0001") => ({
  kind: "registerPayment" as const,
  idempotencyKey: key,
  input: {
    invoiceId: "invoice-1",
    amount: 100,
    currency: "PEN" as const,
    method: "transfer" as const,
  },
});

function controller(fetch: FetchTransport = vi.fn()) {
  const store = new MemoryOfflineCommandStore();
  const client = new CobraClaroClient({
    functionsBaseUrl: "https://south.supabase.example/functions/v1",
    getAccessToken: () => "ephemeral-jwt",
    fetch,
  });
  return {
    store,
    sessions: new MobileSessionController({
      client,
      store,
      deploymentDataRegion: "south-america-west",
    }),
  };
}

describe("mobile session controller", () => {
  it("falla cerrado hasta activar una sesión", async () => {
    const { sessions } = controller();
    expect(sessions.state()).toEqual({ active: false, dataRegion: null });
    expect(() => sessions.pending()).toThrow(MobileSessionRequiredError);
    await expect(sessions.flush()).rejects.toBeInstanceOf(
      MobileSessionRequiredError,
    );
  });

  it("rechaza una sesión de otra región antes de tocar el store", async () => {
    const { sessions, store } = controller();
    expect(() =>
      sessions.activate({
        partitionKey: partitionA,
        dataRegion: "north-america",
      }),
    ).toThrow("no pertenece a la región");
    expect(await store.list(partitionA)).toEqual([]);
  });

  it("aísla las colas al cambiar de cuenta y permite volver a la anterior", async () => {
    const { sessions } = controller();
    sessions.activate({
      partitionKey: partitionA,
      dataRegion: "south-america-west",
    });
    await sessions.enqueue(payment());
    expect(await sessions.pending()).toHaveLength(1);

    sessions.activate({
      partitionKey: partitionB,
      dataRegion: "south-america-west",
    });
    expect(await sessions.pending()).toEqual([]);
    await sessions.enqueue(payment("mobile-payment-0002"));

    sessions.activate({
      partitionKey: partitionA,
      dataRegion: "south-america-west",
    });
    expect((await sessions.pending()).map((item) => item.idempotencyKey))
      .toEqual(["mobile-payment-0001"]);
  });

  it("aborta un flush al cerrar sesión sin borrar el comando pendiente", async () => {
    const fetch = vi.fn<FetchTransport>(
      async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new Error("transport aborted")),
            { once: true },
          );
        }),
    );
    const { sessions, store } = controller(fetch);
    sessions.activate({
      partitionKey: partitionA,
      dataRegion: "south-america-west",
    });
    await sessions.enqueue(payment());
    const flushing = sessions.flush();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));

    expect(sessions.deactivate()).toEqual({
      active: false,
      dataRegion: null,
    });
    await expect(flushing).resolves.toMatchObject({
      inspected: 1,
      succeeded: 0,
    });
    expect(await store.list(partitionA)).toHaveLength(1);
    expect(() => sessions.pending()).toThrow(MobileSessionRequiredError);
  });

  it("logout es idempotente y no destruye otra partición", async () => {
    const { sessions, store } = controller();
    sessions.activate({
      partitionKey: partitionA,
      dataRegion: "south-america-west",
    });
    await sessions.enqueue(payment());
    sessions.deactivate();
    expect(sessions.deactivate()).toEqual({ active: false, dataRegion: null });
    expect(await store.list(partitionA)).toHaveLength(1);
    expect(await store.list(partitionB)).toEqual([]);
  });
});
