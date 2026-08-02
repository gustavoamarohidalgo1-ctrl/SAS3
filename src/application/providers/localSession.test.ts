import { describe, expect, it } from "vitest";
import type { CurrentUser } from "../../domain/models";
import { LOCAL_USER_KEY, readLocalUser } from "./localSession";

class SessionStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

const user: CurrentUser = {
  id: "user-1",
  name: "Ana Torres",
  email: "ana@example.com",
  role: "collector",
  organizationName: "Distribuidora Norte",
};

describe("sesión local", () => {
  it("recupera únicamente usuarios con una estructura válida", () => {
    const storage = new SessionStorage();
    storage.setItem(LOCAL_USER_KEY, JSON.stringify(user));
    expect(readLocalUser(storage)).toEqual(user);
  });

  it("descarta roles desconocidos y objetos parciales", () => {
    const storage = new SessionStorage();
    storage.setItem(
      LOCAL_USER_KEY,
      JSON.stringify({ ...user, role: "superuser" }),
    );
    expect(readLocalUser(storage)).toBeNull();
    storage.setItem(LOCAL_USER_KEY, JSON.stringify({ id: "user-1" }));
    expect(readLocalUser(storage)).toBeNull();
  });
});
