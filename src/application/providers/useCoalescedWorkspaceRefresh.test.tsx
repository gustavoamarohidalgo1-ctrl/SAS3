// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { IdentityGateway } from "../../domain/contracts/IdentityGateway";
import { useCoalescedWorkspaceRefresh } from "./useCoalescedWorkspaceRefresh";

const WINDOW_MS = 750;

function setup() {
  const identity = { id: "user-1", email: "user@example.test" };
  const getCurrentIdentity = vi.fn().mockResolvedValue(identity);
  const loadIdentity = vi.fn().mockResolvedValue(undefined);
  const gateway = {
    getCurrentIdentity,
  } as unknown as IdentityGateway;
  const hook = renderHook(() =>
    useCoalescedWorkspaceRefresh(gateway, loadIdentity),
  );
  return { identity, getCurrentIdentity, loadIdentity, ...hook };
}

async function advanceWindow(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useCoalescedWorkspaceRefresh", () => {
  it("runs a leading refresh immediately when outside the window", async () => {
    vi.useFakeTimers();
    const { result, identity, getCurrentIdentity, loadIdentity } = setup();

    await act(async () => {
      await result.current();
    });

    expect(getCurrentIdentity).toHaveBeenCalledOnce();
    expect(loadIdentity).toHaveBeenCalledOnce();
    expect(loadIdentity).toHaveBeenCalledWith(identity);

    // No trailing work is scheduled by a lone leading refresh.
    await advanceWindow(WINDOW_MS * 4);
    expect(getCurrentIdentity).toHaveBeenCalledOnce();
  });

  it("defers a refresh requested inside the window and runs it when the window elapses", async () => {
    vi.useFakeTimers();
    const { result, getCurrentIdentity, loadIdentity } = setup();

    await act(async () => {
      await result.current();
    });
    expect(getCurrentIdentity).toHaveBeenCalledOnce();

    let trailing: Promise<void> = Promise.resolve();
    await act(async () => {
      trailing = result.current();
    });

    // Not yet: the request is deferred, not dropped.
    await advanceWindow(WINDOW_MS - 100);
    expect(getCurrentIdentity).toHaveBeenCalledOnce();

    await advanceWindow(100);
    expect(getCurrentIdentity).toHaveBeenCalledTimes(2);
    expect(loadIdentity).toHaveBeenCalledTimes(2);
    await act(async () => {
      await trailing;
    });
  });

  it("coalesces multiple in-window calls into a single trailing run", async () => {
    vi.useFakeTimers();
    const { result, getCurrentIdentity, loadIdentity } = setup();

    await act(async () => {
      await result.current();
    });

    const awaiters: Promise<void>[] = [];
    await act(async () => {
      awaiters.push(result.current(), result.current(), result.current());
    });

    await advanceWindow(WINDOW_MS);
    expect(getCurrentIdentity).toHaveBeenCalledTimes(2);
    expect(loadIdentity).toHaveBeenCalledTimes(2);
    await act(async () => {
      await Promise.all(awaiters);
    });
  });

  it("coalesces calls made while a refresh is in flight into one trailing run", async () => {
    vi.useFakeTimers();
    const identity = { id: "user-1", email: "user@example.test" };
    const getCurrentIdentity = vi.fn().mockResolvedValue(identity);
    let releaseLoad!: () => void;
    const loadIdentity = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          releaseLoad = resolve;
        }),
    );
    const gateway = {
      getCurrentIdentity,
    } as unknown as IdentityGateway;
    const { result } = renderHook(() =>
      useCoalescedWorkspaceRefresh(gateway, loadIdentity),
    );

    let leading: Promise<void> = Promise.resolve();
    const awaiters: Promise<void>[] = [];
    await act(async () => {
      leading = result.current();
      // Both calls land while the leading refresh is still in flight.
      awaiters.push(result.current(), result.current());
    });
    expect(getCurrentIdentity).toHaveBeenCalledOnce();

    loadIdentity.mockResolvedValue(undefined);
    await act(async () => {
      releaseLoad();
      await leading;
    });

    // The trailing run waits for the window measured from the completion.
    await advanceWindow(WINDOW_MS);
    expect(getCurrentIdentity).toHaveBeenCalledTimes(2);
    await act(async () => {
      await Promise.all(awaiters);
    });
  });

  it("awaiters of a deferred call resolve with the trailing refresh result", async () => {
    vi.useFakeTimers();
    const stale = { id: "user-1", email: "stale@example.test" };
    const fresh = { id: "user-1", email: "fresh@example.test" };
    const getCurrentIdentity = vi
      .fn()
      .mockResolvedValueOnce(stale)
      .mockResolvedValueOnce(fresh);
    const loadIdentity = vi.fn().mockResolvedValue(undefined);
    const gateway = {
      getCurrentIdentity,
    } as unknown as IdentityGateway;
    const { result } = renderHook(() =>
      useCoalescedWorkspaceRefresh(gateway, loadIdentity),
    );

    await act(async () => {
      await result.current();
    });

    let resolved = false;
    let trailing: Promise<void> = Promise.resolve();
    await act(async () => {
      trailing = result.current();
      void trailing.then(() => {
        resolved = true;
      });
    });

    // The awaiter must not resolve before the trailing run completes.
    await advanceWindow(WINDOW_MS - 50);
    expect(resolved).toBe(false);

    await advanceWindow(50);
    await act(async () => {
      await trailing;
    });
    expect(resolved).toBe(true);
    expect(loadIdentity).toHaveBeenLastCalledWith(fresh);
  });

  it("cancels a pending trailing refresh on unmount", async () => {
    vi.useFakeTimers();
    const { result, unmount, getCurrentIdentity, loadIdentity } = setup();

    await act(async () => {
      await result.current();
    });

    let trailing: Promise<void> = Promise.resolve();
    await act(async () => {
      trailing = result.current();
    });

    unmount();
    await advanceWindow(WINDOW_MS * 4);

    expect(getCurrentIdentity).toHaveBeenCalledOnce();
    expect(loadIdentity).toHaveBeenCalledOnce();
    // Awaiters are released instead of hanging forever.
    await trailing;
  });
});
