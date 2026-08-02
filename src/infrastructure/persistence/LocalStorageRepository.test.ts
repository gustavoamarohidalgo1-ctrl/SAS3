import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LOCAL_SNAPSHOT_SCHEMA_VERSION,
  LOCAL_SNAPSHOT_RETENTION_MS,
  LocalStorageRepository,
  UnsupportedLocalSnapshotVersionError,
} from "./LocalStorageRepository";
import type { CobraClaroSnapshot } from "../../domain/contracts/CobraClaroRepository";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

const emptySnapshot: CobraClaroSnapshot = {
  invoices: [],
  payments: [],
  promises: [],
  evaluations: [],
};

describe("LocalStorageRepository", () => {
  it("guarda y recupera un snapshot mediante el contrato", () => {
    const repository = new LocalStorageRepository(new MemoryStorage(), "test");
    repository.save(emptySnapshot);
    expect(repository.load()).toEqual(emptySnapshot);
  });

  it("elimina el snapshot sin afectar el contrato", () => {
    const repository = new LocalStorageRepository(new MemoryStorage(), "test");
    repository.save(emptySnapshot);
    repository.clear();
    expect(repository.load()).toBeNull();
  });

  it("rechaza JSON válido que no cumple el contrato del snapshot", () => {
    const storage = new MemoryStorage();
    storage.setItem("test", JSON.stringify({ invoices: [] }));
    const repository = new LocalStorageRepository(storage, "test");
    expect(repository.load()).toBeNull();
  });

  it("rechaza comandos procesados con tipos inesperados", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      "test",
      JSON.stringify({ ...emptySnapshot, processedCommands: [42] }),
    );
    const repository = new LocalStorageRepository(storage, "test");
    expect(repository.load()).toBeNull();
  });

  it("estampa la versión actual al guardar y recupera el round-trip", () => {
    const storage = new MemoryStorage();
    const repository = new LocalStorageRepository(storage, "test");
    repository.save(emptySnapshot);

    const persisted = JSON.parse(storage.getItem("test") ?? "{}") as unknown;
    expect(persisted).toMatchObject({
      schemaVersion: LOCAL_SNAPSHOT_SCHEMA_VERSION,
    });
    expect(repository.load()).toEqual(emptySnapshot);
  });

  it("migra snapshots heredados guardados sin versión", () => {
    const storage = new MemoryStorage();
    storage.setItem("test", JSON.stringify(emptySnapshot));
    const repository = new LocalStorageRepository(storage, "test");

    expect(repository.load()).toEqual({
      ...emptySnapshot,
      processedCommands: [],
      outbox: [],
    });
  });

  it("deja de cargar datos demo vencidos sin destruir la copia local", () => {
    const storage = new MemoryStorage();
    const savedAt = new Date("2026-01-01T00:00:00.000Z");
    const repository = new LocalStorageRepository(
      storage,
      "test",
      () => savedAt,
    );
    repository.save(emptySnapshot);

    const expiredRepository = new LocalStorageRepository(
      storage,
      "test",
      () => new Date(savedAt.getTime() + LOCAL_SNAPSHOT_RETENTION_MS + 1),
    );

    expect(expiredRepository.load()).toBeNull();
    expect(storage.getItem("test")).not.toBeNull();
  });

  describe("ante una versión más reciente", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    function storageFromNewerRelease() {
      const storage = new MemoryStorage();
      storage.setItem(
        "test",
        JSON.stringify({
          ...emptySnapshot,
          schemaVersion: LOCAL_SNAPSHOT_SCHEMA_VERSION + 1,
        }),
      );
      return storage;
    }

    it("falla de forma explícita al cargar", () => {
      const repository = new LocalStorageRepository(
        storageFromNewerRelease(),
        "test",
      );
      expect(() => repository.load()).toThrow(
        UnsupportedLocalSnapshotVersionError,
      );
    });

    it("no sobrescribe el dato guardado al persistir", () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const storage = storageFromNewerRelease();
      const before = storage.getItem("test");
      const repository = new LocalStorageRepository(storage, "test");

      repository.save(emptySnapshot);

      expect(storage.getItem("test")).toBe(before);
      expect(console.warn).toHaveBeenCalledOnce();
    });
  });
});
