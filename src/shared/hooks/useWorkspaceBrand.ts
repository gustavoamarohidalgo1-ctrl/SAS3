import { useEffect, useState } from "react";
import {
  loadWorkspaceBrand,
  workspaceBrandEvent,
  type WorkspaceBrand,
} from "../lib/workspaceBrand";
import { scopedStorageKey, usePersistenceScope } from "./PersistenceScopeContext";

export function useWorkspaceBrand() {
  const storageKey = scopedStorageKey("cobraclaro:workspace-brand", usePersistenceScope());
  const [brand, setBrand] = useState<WorkspaceBrand>(() => loadWorkspaceBrand(storageKey));
  useEffect(() => {
    const update = (event: Event) => setBrand(
      (event as CustomEvent<WorkspaceBrand>).detail ?? loadWorkspaceBrand(storageKey),
    );
    window.addEventListener(workspaceBrandEvent, update);
    return () => window.removeEventListener(workspaceBrandEvent, update);
  }, [storageKey]);
  return brand;
}
