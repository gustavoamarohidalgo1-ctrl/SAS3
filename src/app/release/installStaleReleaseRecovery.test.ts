import { describe, expect, it, vi } from "vitest";
import { installStaleReleaseRecovery } from "./installStaleReleaseRecovery";

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}

function preloadError() {
  return new Event("vite:preloadError", { cancelable: true });
}

describe("installStaleReleaseRecovery", () => {
  it("recarga una sola vez por release y deja que el segundo error llegue al boundary", () => {
    const target = new EventTarget();
    const storage = new MemoryStorage();
    const reload = vi.fn();
    const uninstall = installStaleReleaseRecovery({
      releaseId: "release-a",
      target,
      storage,
      reload,
    });

    const firstError = preloadError();
    target.dispatchEvent(firstError);
    expect(firstError.defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    const repeatedError = preloadError();
    target.dispatchEvent(repeatedError);
    expect(repeatedError.defaultPrevented).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    uninstall();
    target.dispatchEvent(preloadError());
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("permite una recuperación independiente al cambiar la release", () => {
    const target = new EventTarget();
    const storage = new MemoryStorage();
    const reload = vi.fn();

    installStaleReleaseRecovery({
      releaseId: "release-a",
      target,
      storage,
      reload,
    });
    target.dispatchEvent(preloadError());

    const secondTarget = new EventTarget();
    installStaleReleaseRecovery({
      releaseId: "release-b",
      target: secondTarget,
      storage,
      reload,
    });
    const nextReleaseError = preloadError();
    secondTarget.dispatchEvent(nextReleaseError);

    expect(nextReleaseError.defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("no intercepta el error si sessionStorage no está disponible", () => {
    const target = new EventTarget();
    const reload = vi.fn();
    const storage = {
      getItem() {
        throw new Error("storage unavailable");
      },
      setItem() {
        throw new Error("storage unavailable");
      },
    };
    installStaleReleaseRecovery({
      releaseId: "release-a",
      target,
      storage,
      reload,
    });

    const error = preloadError();
    target.dispatchEvent(error);

    expect(error.defaultPrevented).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
