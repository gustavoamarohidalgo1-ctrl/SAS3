const SAFE_LEGACY_KEYS = [
  "cobraclaro:dashboard-preferences",
  "cobraclaro:invoice-table-columns",
  "cobraclaro:invoice-sort",
  "cobraclaro:portfolio-status",
  "cobraclaro:shortcuts",
  "cobraclaro:experience-preferences",
  "cobraclaro.pilot-onboarding.v1",
] as const;

const SENSITIVE_EXACT_KEYS = new Set([
  "cobraclaro:portfolio-search",
  "cobraclaro:saved-portfolio-views",
  "cobraclaro:import-mappings",
  "cobraclaro:visual-workflow",
  "cobraclaro:omnichannel",
  "cobraclaro:contact-policies",
  "cobraclaro:payment-plans",
  "cobraclaro:role-templates",
]);
const SENSITIVE_PREFIXES = [
  "cobraclaro:invoice-note:",
  "cobraclaro:invoice-draft",
  "cobraclaro:import-draft",
  "cobraclaro:message-draft",
] as const;

export interface LegacyStorageMigrationReport {
  migrated: number;
  purged: number;
  skipped: boolean;
}

function scopePrefix(scope: string) {
  return `cobraclaro:${scope}:`;
}

function scopedKey(key: string, scope: string) {
  return scopePrefix(scope) + key.replace(/^cobraclaro(?::|-)/u, "");
}

export function migrateLegacyScopedStorage(
  storage: Storage,
  scope: string,
): LegacyStorageMigrationReport {
  const marker = scopedKey("cobraclaro:legacy-storage-migrated-v1", scope);
  if (storage.getItem(marker)) return { migrated: 0, purged: 0, skipped: true };
  let migrated = 0;
  let purged = 0;
  for (const legacyKey of SAFE_LEGACY_KEYS) {
    const value = storage.getItem(legacyKey);
    if (value === null) continue;
    const destination = scopedKey(legacyKey, scope);
    if (storage.getItem(destination) === null) storage.setItem(destination, value);
    storage.removeItem(legacyKey);
    migrated += 1;
  }
  const existingKeys = Array.from(
    { length: storage.length }, (_, index) => storage.key(index),
  ).filter((key): key is string => Boolean(key));
  for (const key of existingKeys) {
    if (SENSITIVE_EXACT_KEYS.has(key) ||
        SENSITIVE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      storage.removeItem(key);
      purged += 1;
    }
  }
  storage.setItem(marker, JSON.stringify({ migratedAt: new Date().toISOString() }));
  return { migrated, purged, skipped: false };
}

export function purgeSensitiveScopedStorage(storage: Storage, scope: string) {
  const prefix = scopePrefix(scope);
  const keys = Array.from(
    { length: storage.length }, (_, index) => storage.key(index),
  ).filter((key): key is string => Boolean(key));
  let purged = 0;
  for (const key of keys) {
    if (!key.startsWith(prefix)) continue;
    const suffix = key.slice(prefix.length);
    if (/^(?:invoice-note:|invoice-draft|import-draft|message-draft)/u.test(suffix)) {
      storage.removeItem(key);
      purged += 1;
    }
  }
  return purged;
}
