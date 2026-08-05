import { describe, expect, it } from "vitest";
import {
  migrateLegacyScopedStorage,
  purgeSensitiveScopedStorage,
} from "./migrateLegacyScopedStorage";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe("migración de almacenamiento heredado", () => {
  it("migra solo preferencias seguras y purga borradores ambiguos", () => {
    const storage = new MemoryStorage();
    storage.setItem("cobraclaro:shortcuts", '{"operations":"g"}');
    storage.setItem("cobraclaro:invoice-note:invoice-1", "dato financiero");
    storage.setItem("unrelated", "keep");
    expect(migrateLegacyScopedStorage(storage, "org-a:user-1")).toMatchObject({
      migrated: 1, purged: 1, skipped: false,
    });
    expect(storage.getItem("cobraclaro:org-a:user-1:shortcuts")).toContain("operations");
    expect(storage.getItem("cobraclaro:invoice-note:invoice-1")).toBeNull();
    expect(storage.getItem("unrelated")).toBe("keep");
    expect(migrateLegacyScopedStorage(storage, "org-a:user-1").skipped).toBe(true);
  });

  it("elimina borradores del scope al cerrar sesión", () => {
    const storage = new MemoryStorage();
    storage.setItem("cobraclaro:org-a:user-1:invoice-draft", "secret");
    storage.setItem("cobraclaro:org-b:user-2:invoice-draft", "other");
    storage.setItem("cobraclaro:org-a:user-1:shortcuts", "safe");
    expect(purgeSensitiveScopedStorage(storage, "org-a:user-1")).toBe(1);
    expect(storage.getItem("cobraclaro:org-b:user-2:invoice-draft")).toBe("other");
    expect(storage.getItem("cobraclaro:org-a:user-1:shortcuts")).toBe("safe");
  });
});
