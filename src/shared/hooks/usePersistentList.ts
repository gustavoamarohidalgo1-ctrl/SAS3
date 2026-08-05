import { useEffect, useState } from "react";
import { scopedStorageKey, usePersistenceScope } from "./PersistenceScopeContext";

export function usePersistentList<T>(key: string, initial: T[]) {
  const storageKey = scopedStorageKey(key, usePersistenceScope());
  const [items, setItems] = useState<T[]>(() => {
    try {
      const raw = window.localStorage?.getItem(storageKey);
      if (!raw) return initial;
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as T[]) : initial;
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    try { window.localStorage?.setItem(storageKey, JSON.stringify(items)); }
    catch { /* El almacenamiento puede estar bloqueado por el navegador. */ }
  }, [items, storageKey]);

  function update(next: T[]) {
    setItems(next);
  }

  return [items, update] as const;
}
