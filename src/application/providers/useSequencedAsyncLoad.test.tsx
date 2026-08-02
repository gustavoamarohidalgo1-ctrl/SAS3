// @vitest-environment jsdom

import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useSequencedAsyncLoad } from "./useSequencedAsyncLoad";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useSequencedAsyncLoad", () => {
  it("solo publica el resultado de la carga más reciente", async () => {
    const { result } = renderHook(() => useSequencedAsyncLoad());
    const published: string[] = [];

    const stale = deferred<string>();
    const fresh = deferred<string>();
    const staleToken = result.current.next();
    const freshToken = result.current.next();

    void stale.promise.then((value) => {
      if (result.current.isCurrent(staleToken)) published.push(value);
    });
    void fresh.promise.then((value) => {
      if (result.current.isCurrent(freshToken)) published.push(value);
    });

    fresh.resolve("fresca");
    stale.resolve("obsoleta");
    await Promise.all([stale.promise, fresh.promise]);

    expect(published).toEqual(["fresca"]);
  });

  it("invalidate descarta respuestas todavía en vuelo", async () => {
    const { result } = renderHook(() => useSequencedAsyncLoad());
    const published: string[] = [];

    const pending = deferred<string>();
    const token = result.current.next();
    void pending.promise.then((value) => {
      if (result.current.isCurrent(token)) published.push(value);
    });

    result.current.invalidate();
    pending.resolve("tardía");
    await pending.promise;

    expect(published).toEqual([]);
    expect(result.current.peek()).toBe(token + 1);
  });

  it("peek lee la secuencia vigente sin invalidarla", () => {
    const { result } = renderHook(() => useSequencedAsyncLoad());
    const token = result.current.next();

    expect(result.current.peek()).toBe(token);
    expect(result.current.isCurrent(token)).toBe(true);
  });

  it("mantiene estables las funciones entre renders", () => {
    const { result, rerender } = renderHook(() => useSequencedAsyncLoad());
    const before = result.current;

    rerender();

    expect(result.current).toBe(before);
    expect(result.current.next).toBe(before.next);
    expect(result.current.isCurrent).toBe(before.isCurrent);
  });

  it("propaga el error de la secuencia vigente sin silenciarlo", async () => {
    const { result } = renderHook(() => useSequencedAsyncLoad());
    const failing = deferred<string>();
    const token = result.current.next();

    const observed: string[] = [];
    void failing.promise.catch((cause: unknown) => {
      if (result.current.isCurrent(token)) {
        observed.push(cause instanceof Error ? cause.message : "desconocido");
      }
    });

    failing.reject(new Error("sin conexión"));
    await failing.promise.catch(() => undefined);

    expect(observed).toEqual(["sin conexión"]);
  });
});
