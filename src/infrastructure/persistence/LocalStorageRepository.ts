import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import {
  LOCAL_SNAPSHOT_SCHEMA_VERSION,
  UnsupportedLocalSnapshotVersionError,
  migrateLocalSnapshot,
  readLocalSnapshotVersion,
} from "./localSnapshotMigrations";

const DEFAULT_KEY = "cobraclaro-pilot-v2";
export const LOCAL_SNAPSHOT_RETENTION_MS = 30 * 24 * 60 * 60 * 1_000;

export {
  LOCAL_SNAPSHOT_SCHEMA_VERSION,
  UnsupportedLocalSnapshotVersionError,
  isCobraClaroSnapshot,
  migrateLocalSnapshot,
} from "./localSnapshotMigrations";

export class LocalStorageRepository implements CobraClaroRepository {
  constructor(
    private readonly storage: Storage,
    private readonly key = DEFAULT_KEY,
    private readonly now: () => Date = () => new Date(),
  ) {}

  load(): CobraClaroSnapshot | null {
    try {
      const raw = this.storage.getItem(this.key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as unknown;
      if (this.isExpired(parsed)) return null;
      return migrateLocalSnapshot(parsed);
    } catch (cause) {
      if (cause instanceof UnsupportedLocalSnapshotVersionError) throw cause;
      return null;
    }
  }

  save(snapshot: CobraClaroSnapshot) {
    const storedVersion = this.storedSchemaVersion();
    if (
      storedVersion !== null &&
      storedVersion > LOCAL_SNAPSHOT_SCHEMA_VERSION
    ) {
      console.warn(
        `[cobraclaro] Se conserva el snapshot local con versión ` +
          `${storedVersion}; esta compilación soporta hasta ` +
          `${LOCAL_SNAPSHOT_SCHEMA_VERSION}.`,
      );
      return;
    }
    this.storage.setItem(
      this.key,
      JSON.stringify({
        ...snapshot,
        schemaVersion: LOCAL_SNAPSHOT_SCHEMA_VERSION,
        savedAt: this.now().toISOString(),
      }),
    );
  }

  clear() {
    this.storage.removeItem(this.key);
  }

  private storedSchemaVersion(): number | null {
    try {
      const raw = this.storage.getItem(this.key);
      if (!raw) return null;
      return readLocalSnapshotVersion(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  private isExpired(raw: unknown) {
    if (!raw || typeof raw !== "object" || !("savedAt" in raw)) return false;
    const savedAt = Reflect.get(raw, "savedAt");
    if (typeof savedAt !== "string") return false;
    const savedAtMs = Date.parse(savedAt);
    return (
      Number.isFinite(savedAtMs) &&
      this.now().getTime() - savedAtMs > LOCAL_SNAPSHOT_RETENTION_MS
    );
  }
}
