import type { CobraClaroSnapshot } from "../../domain/contracts/CobraClaroRepository";

// Versión del formato persistido en localStorage. Los snapshots escritos antes
// de introducir el versionado se consideran versión 1.
export const LOCAL_SNAPSHOT_SCHEMA_VERSION = 2;

export class UnsupportedLocalSnapshotVersionError extends Error {
  constructor(public readonly foundVersion: number) {
    super(
      `Snapshot local con versión ${foundVersion} no soportada ` +
        `(máxima soportada: ${LOCAL_SNAPSHOT_SCHEMA_VERSION}).`,
    );
    this.name = "UnsupportedLocalSnapshotVersionError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isCobraClaroSnapshot(
  value: unknown,
): value is CobraClaroSnapshot {
  if (!isRecord(value)) return false;
  return (
    (value.clients === undefined || Array.isArray(value.clients)) &&
    Array.isArray(value.invoices) &&
    Array.isArray(value.payments) &&
    Array.isArray(value.promises) &&
    Array.isArray(value.evaluations) &&
    (value.processedCommands === undefined ||
      (Array.isArray(value.processedCommands) &&
        value.processedCommands.every((item) => typeof item === "string"))) &&
    (value.outbox === undefined || Array.isArray(value.outbox))
  );
}

// Sin versión persistida se asume el formato heredado (1). Cualquier otra
// lectura inválida se trata como dato corrupto (null).
export function readLocalSnapshotVersion(raw: unknown): number | null {
  if (!isRecord(raw)) return null;
  const version = raw.schemaVersion;
  if (version === undefined) return 1;
  if (typeof version === "number" && Number.isInteger(version) && version >= 1) {
    return version;
  }
  return null;
}

// Cada migración lleva el snapshot de la versión N a la N + 1, en orden.
const migrations: Readonly<
  Record<number, (snapshot: CobraClaroSnapshot) => CobraClaroSnapshot>
> = {
  // v1 → v2: la versión 2 materializa las colas de comandos y eventos.
  1: (snapshot) => ({
    ...snapshot,
    processedCommands: snapshot.processedCommands ?? [],
    outbox: snapshot.outbox ?? [],
  }),
};

export function migrateLocalSnapshot(raw: unknown): CobraClaroSnapshot | null {
  const version = readLocalSnapshotVersion(raw);
  if (version === null) return null;
  if (version > LOCAL_SNAPSHOT_SCHEMA_VERSION) {
    throw new UnsupportedLocalSnapshotVersionError(version);
  }
  if (!isCobraClaroSnapshot(raw)) return null;
  const persisted = { ...raw } as CobraClaroSnapshot &
    Record<string, unknown>;
  delete persisted.schemaVersion;
  delete persisted.savedAt;
  let migrated: CobraClaroSnapshot = persisted;
  for (
    let current = version;
    current < LOCAL_SNAPSHOT_SCHEMA_VERSION;
    current += 1
  ) {
    const migrate = migrations[current];
    if (!migrate) return null;
    migrated = migrate(migrated);
  }
  return migrated;
}
