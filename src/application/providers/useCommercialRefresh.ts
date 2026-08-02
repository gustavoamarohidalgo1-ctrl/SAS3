import { useCallback, type Dispatch, type SetStateAction } from "react";
import type {
  WorkspaceData,
  WorkspaceQueryGateway,
} from "../../domain/contracts/WorkspaceGateway";

export function useCommercialRefresh(
  queryGateway: WorkspaceQueryGateway,
  setWorkspace: Dispatch<SetStateAction<WorkspaceData | null>>,
) {
  return useCallback(async () => {
    const commercial = await queryGateway.loadCommercialWorkspace();
    setWorkspace((current) => current ? { ...current, ...commercial } : current);
  }, [queryGateway, setWorkspace]);
}
