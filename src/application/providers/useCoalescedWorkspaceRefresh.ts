import { useCallback, useEffect, useRef } from "react";
import type {
  AuthIdentity,
  IdentityGateway,
} from "../../domain/contracts/IdentityGateway";

const REFRESH_WINDOW_MS = 750;

interface Deferred {
  promise: Promise<void>;
  resolve: () => void;
  reject: (reason: unknown) => void;
}

export function useCoalescedWorkspaceRefresh(
  identityGateway: IdentityGateway,
  loadIdentity: (identity: AuthIdentity | null) => Promise<void>,
) {
  const inFlight = useRef<Promise<void> | null>(null);
  const lastCompletedAt = useRef(0);
  const trailingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trailingDeferred = useRef<Deferred | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (trailingTimer.current !== null) {
        clearTimeout(trailingTimer.current);
        trailingTimer.current = null;
      }
      // Release awaiters without running another refresh after unmount.
      trailingDeferred.current?.resolve();
      trailingDeferred.current = null;
    };
  }, []);

  return useCallback((): Promise<void> => {
    const executeRefresh = (): Promise<void> => {
      const request = (async () => {
        const identity = await identityGateway.getCurrentIdentity();
        await loadIdentity(identity);
        lastCompletedAt.current = Date.now();
      })();
      inFlight.current = request;
      const onSettled = () => {
        if (inFlight.current === request) inFlight.current = null;
        // A trailing run requested while this refresh was in flight is
        // scheduled once the window measured from this completion elapses.
        if (
          mounted.current &&
          trailingDeferred.current &&
          trailingTimer.current === null
        ) {
          armTrailingTimer();
        }
      };
      void request.then(onSettled, onSettled);
      return request;
    };

    const armTrailingTimer = () => {
      const delay = Math.max(
        0,
        REFRESH_WINDOW_MS - (Date.now() - lastCompletedAt.current),
      );
      trailingTimer.current = setTimeout(() => {
        trailingTimer.current = null;
        const deferred = trailingDeferred.current;
        trailingDeferred.current = null;
        if (!mounted.current || !deferred) return;
        void executeRefresh().then(deferred.resolve, deferred.reject);
      }, delay);
    };

    const ensureTrailing = (): Promise<void> => {
      if (!trailingDeferred.current) {
        let resolve!: () => void;
        let reject!: (reason: unknown) => void;
        const promise = new Promise<void>((res, rej) => {
          resolve = res;
          reject = rej;
        });
        trailingDeferred.current = { promise, resolve, reject };
      }
      if (trailingTimer.current === null && !inFlight.current) {
        armTrailingTimer();
      }
      return trailingDeferred.current.promise;
    };

    if (
      !inFlight.current &&
      Date.now() - lastCompletedAt.current >= REFRESH_WINDOW_MS
    ) {
      // Leading edge: run now, flushing any pending trailing into this run.
      if (trailingTimer.current !== null) {
        clearTimeout(trailingTimer.current);
        trailingTimer.current = null;
      }
      const deferred = trailingDeferred.current;
      trailingDeferred.current = null;
      const request = executeRefresh();
      if (deferred) void request.then(deferred.resolve, deferred.reject);
      return request;
    }
    // Trailing edge: coalesce every call into a single deferred run whose
    // promise resolves with that run's fresh result.
    return ensureTrailing();
  }, [identityGateway, loadIdentity]);
}
