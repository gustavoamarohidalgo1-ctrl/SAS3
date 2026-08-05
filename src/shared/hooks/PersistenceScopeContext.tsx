/* eslint-disable react-refresh/only-export-components -- provider and pure key helpers form one persistence boundary */
import { createContext, useContext, useState, type ReactNode } from "react";
import { migrateLegacyScopedStorage } from "../lib/migrateLegacyScopedStorage";

const PersistenceScopeContext = createContext<string | null>(null);

export function PersistenceScopeProvider({
  scope,
  children,
}: {
  scope: string;
  children: ReactNode;
}) {
  useState(() => {
    try { migrateLegacyScopedStorage(window.localStorage, scope); }
    catch { /* El almacenamiento es opcional o puede estar bloqueado. */ }
    return true;
  });
  return (
    <PersistenceScopeContext.Provider value={scope}>
      {children}
    </PersistenceScopeContext.Provider>
  );
}

export function usePersistenceScope() {
  return useContext(PersistenceScopeContext);
}

export function scopedStorageKey(key: string, scope: string | null) {
  if (!scope) return key;
  const suffix = key.replace(/^cobraclaro(?::|-)/u, "");
  return `cobraclaro:${scope}:${suffix}`;
}

export function storagePrefixForScope(scope: string | null) {
  return scope ? `cobraclaro:${scope}:` : "cobraclaro";
}
