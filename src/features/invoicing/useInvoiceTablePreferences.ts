import { useEffect, useState } from "react";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";

export interface InvoiceTableColumns {
  client: boolean;
  invoice: boolean;
  due: boolean;
  status: boolean;
  amount: boolean;
}

export type InvoiceTableDensity = "compact" | "comfortable";

const defaults: InvoiceTableColumns = {
  client: true,
  invoice: true,
  due: true,
  status: true,
  amount: true,
};
const baseKey = "cobraclaro:invoice-table-columns";
const densityBaseKey = "cobraclaro:invoice-table-density";

export function useInvoiceTablePreferences() {
  const key = scopedStorageKey(baseKey, usePersistenceScope());
  const densityKey = scopedStorageKey(densityBaseKey, usePersistenceScope());
  const [columns, setColumns] = useState<InvoiceTableColumns>(() => {
    try {
      return { ...defaults, ...JSON.parse(window.localStorage?.getItem(key) ?? "null") };
    } catch {
      return defaults;
    }
  });
  const [density, setDensity] = useState<InvoiceTableDensity>(() =>
    window.localStorage?.getItem(densityKey) === "compact" ? "compact" : "comfortable");
  useEffect(() => {
    try { window.localStorage?.setItem(key, JSON.stringify(columns)); }
    catch { /* El almacenamiento puede estar bloqueado. */ }
  }, [columns, key]);
  useEffect(() => {
    try { window.localStorage?.setItem(densityKey, density); }
    catch { /* La preferencia sigue activa durante la sesión. */ }
  }, [density, densityKey]);
  return [columns, setColumns, density, setDensity] as const;
}
