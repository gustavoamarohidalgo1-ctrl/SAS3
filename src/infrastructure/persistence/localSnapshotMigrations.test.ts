import { describe, expect, it } from "vitest";
import type { CobraClaroSnapshot } from "../../domain/contracts/CobraClaroRepository";
import {
  LOCAL_SNAPSHOT_SCHEMA_VERSION,
  UnsupportedLocalSnapshotVersionError,
  migrateLocalSnapshot,
  readLocalSnapshotVersion,
} from "./localSnapshotMigrations";

const legacySnapshot: CobraClaroSnapshot = {
  invoices: [],
  payments: [],
  promises: [],
  evaluations: [],
};

describe("migrateLocalSnapshot", () => {
  it("migra un snapshot heredado sin versión a la versión actual", () => {
    const migrated = migrateLocalSnapshot(legacySnapshot);

    expect(migrated).toEqual({
      ...legacySnapshot,
      processedCommands: [],
      outbox: [],
    });
    expect(migrated).not.toHaveProperty("schemaVersion");
  });

  it("conserva un snapshot ya persistido en la versión actual", () => {
    const current = {
      ...legacySnapshot,
      processedCommands: ["command-1"],
      outbox: [],
      schemaVersion: LOCAL_SNAPSHOT_SCHEMA_VERSION,
    };

    const migrated = migrateLocalSnapshot(current);

    expect(migrated).toEqual({
      ...legacySnapshot,
      processedCommands: ["command-1"],
      outbox: [],
    });
  });

  it("aplica la cadena de migraciones de forma determinista", () => {
    const first = migrateLocalSnapshot(legacySnapshot);
    const second = migrateLocalSnapshot(legacySnapshot);

    expect(second).toEqual(first);
    expect(migrateLocalSnapshot(first)).toEqual(first);
  });

  it("rechaza datos que no cumplen la forma del snapshot", () => {
    expect(migrateLocalSnapshot(null)).toBeNull();
    expect(migrateLocalSnapshot("snapshot")).toBeNull();
    expect(migrateLocalSnapshot({ invoices: [] })).toBeNull();
    expect(
      migrateLocalSnapshot({ ...legacySnapshot, processedCommands: [42] }),
    ).toBeNull();
  });

  it("rechaza versiones malformadas como dato corrupto", () => {
    expect(readLocalSnapshotVersion({ schemaVersion: "2" })).toBeNull();
    expect(readLocalSnapshotVersion({ schemaVersion: 0 })).toBeNull();
    expect(readLocalSnapshotVersion({ schemaVersion: 1.5 })).toBeNull();
    expect(
      migrateLocalSnapshot({
        ...legacySnapshot,
        schemaVersion: "reciente",
      }),
    ).toBeNull();
  });

  it("falla de forma explícita ante una versión más reciente", () => {
    const fromNewerRelease = {
      ...legacySnapshot,
      schemaVersion: LOCAL_SNAPSHOT_SCHEMA_VERSION + 1,
    };

    expect(() => migrateLocalSnapshot(fromNewerRelease)).toThrow(
      UnsupportedLocalSnapshotVersionError,
    );
    expect(() => migrateLocalSnapshot(fromNewerRelease)).toThrow(
      `versión ${LOCAL_SNAPSHOT_SCHEMA_VERSION + 1} no soportada`,
    );
  });
});
