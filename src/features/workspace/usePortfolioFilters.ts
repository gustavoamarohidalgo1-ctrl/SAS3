import { useEffect, useState } from "react";
import type { InvoiceFilter } from "../invoicing/InvoiceTable";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";

export function usePortfolioFilters() {
  const scope = usePersistenceScope();
  const searchKey = scopedStorageKey("cobraclaro:portfolio-search", scope);
  const statusKey = scopedStorageKey("cobraclaro:portfolio-status", scope);
  const [search, setSearch] = useState(() =>
    window.localStorage?.getItem(searchKey) ?? "");
  const [status, setStatus] = useState<InvoiceFilter>(() =>
    (window.localStorage?.getItem(statusKey) as InvoiceFilter | null) ?? "all");
  useEffect(() => {
    try {
      window.localStorage?.setItem(searchKey, search);
      window.localStorage?.setItem(statusKey, status);
    } catch { /* Los filtros continúan en memoria. */ }
  }, [search, searchKey, status, statusKey]);
  return { search, setSearch, status, setStatus };
}
