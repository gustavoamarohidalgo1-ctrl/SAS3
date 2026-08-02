import { useEffect } from "react";
import type { WorkspaceQueryGateway } from "../../domain/contracts/WorkspaceGateway";

export function useWorkspaceRealtime({
  organizationId,
  queryGateway,
  refresh,
}: {
  organizationId?: string;
  queryGateway: WorkspaceQueryGateway;
  refresh: () => Promise<void>;
}) {
  useEffect(() => {
    if (!organizationId || !queryGateway.subscribeToWorkspaceChanges) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = queryGateway.subscribeToWorkspaceChanges(
      organizationId,
      () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (document.visibilityState === "visible") {
            void refresh().catch(() => undefined);
          }
        }, 350);
      },
    );
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [organizationId, queryGateway, refresh]);
}
