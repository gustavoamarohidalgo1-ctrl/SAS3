const RELOAD_MARKER_PREFIX = "cobraclaro:asset-recovery:";

type EventTargetLike = Pick<EventTarget, "addEventListener" | "removeEventListener">;

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export type StaleReleaseRecoveryOptions = {
  releaseId: string;
  target?: EventTargetLike;
  storage?: StorageLike;
  reload?: () => void;
};

/**
 * Vite emits `vite:preloadError` when a lazy chunk cannot be downloaded.
 *
 * A release-aware marker permits one automatic refresh in the current browser
 * session. If the refreshed release still fails, the event is left untouched
 * so React's capability boundary can present its recoverable error state.
 */
export function installStaleReleaseRecovery({
  releaseId,
  target = window,
  storage = window.sessionStorage,
  reload = () => window.location.reload(),
}: StaleReleaseRecoveryOptions): () => void {
  const marker = `${RELOAD_MARKER_PREFIX}${releaseId}`;

  const onPreloadError: EventListener = (event) => {
    try {
      if (storage.getItem(marker) === "attempted") return;

      storage.setItem(marker, "attempted");
      if (storage.getItem(marker) !== "attempted") return;
    } catch {
      // Storage can be unavailable in restricted browsing contexts. In that
      // case the error reaches the capability boundary instead of risking a
      // reload loop.
      return;
    }

    event.preventDefault();
    reload();
  };

  target.addEventListener("vite:preloadError", onPreloadError);

  return () => {
    target.removeEventListener("vite:preloadError", onPreloadError);
  };
}
