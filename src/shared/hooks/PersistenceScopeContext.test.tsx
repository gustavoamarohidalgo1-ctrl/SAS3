// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ReactNode } from "react";
import {
  PersistenceScopeProvider,
  scopedStorageKey,
} from "./PersistenceScopeContext";
import { usePersistentObject } from "./usePersistentObject";

function wrapper(scope: string) {
  return function Scope({ children }: { children: ReactNode }) {
    return <PersistenceScopeProvider scope={scope}>{children}</PersistenceScopeProvider>;
  };
}

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe("persistencia aislada", () => {
  beforeEach(() => Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: new MemoryStorage(),
  }));
  afterEach(cleanup);

  it("separa preferencias de dos organizaciones y usuarios", () => {
    const first = renderHook(
      () => usePersistentObject("cobraclaro:filters", { status: "all" }),
      { wrapper: wrapper("org-a:user-1") },
    );
    act(() => first.result.current[1]({ status: "overdue" }));
    first.unmount();

    const second = renderHook(
      () => usePersistentObject("cobraclaro:filters", { status: "all" }),
      { wrapper: wrapper("org-b:user-1") },
    );

    expect(second.result.current[0].status).toBe("all");
    expect(window.localStorage.getItem(
      scopedStorageKey("cobraclaro:filters", "org-a:user-1"),
    )).toContain("overdue");
    expect(window.localStorage.getItem(
      scopedStorageKey("cobraclaro:filters", "org-b:user-1"),
    )).toContain("all");
  });

  it("continúa funcionando cuando el navegador bloquea el almacenamiento", () => {
    const original = window.localStorage.setItem.bind(window.localStorage);
    window.localStorage.setItem = () => { throw new DOMException("blocked"); };
    const hook = renderHook(
      () => usePersistentObject("cobraclaro:filters", { status: "all" }),
      { wrapper: wrapper("org-a:user-1") },
    );
    expect(() => act(() => hook.result.current[1]({ status: "paid" }))).not.toThrow();
    expect(hook.result.current[0].status).toBe("paid");
    window.localStorage.setItem = original;
  });
});
