import { useEffect, useState } from "react";
import { scopedStorageKey, usePersistenceScope } from "./PersistenceScopeContext";

export function usePersistentObject<T extends object>(key: string, defaults: T) {
  const storageKey = scopedStorageKey(key, usePersistenceScope());
  const [value, setValue] = useState<T>(() => {
    try {
      const stored: unknown = JSON.parse(
        window.localStorage?.getItem(storageKey) ?? "null",
      );
      return stored && typeof stored === "object" && !Array.isArray(stored)
        ? { ...defaults, ...stored }
        : defaults;
    } catch { return defaults; }
  });
  useEffect(() => {
    try {
      window.localStorage?.setItem(storageKey, JSON.stringify(value));
    } catch {
      // El almacenamiento es opcional y puede estar bloqueado o sin cuota.
    }
  }, [storageKey, value]);
  return [value, setValue] as const;
}
