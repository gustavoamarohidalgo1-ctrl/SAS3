import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

interface RouterValue {
  pathname: string;
  search: string;
  navigate: (path: string, options?: { replace?: boolean }) => void;
}

const RouterContext = createContext<RouterValue | null>(null);

export function AppRouter({ children }: { children: ReactNode }) {
  const [pathname, setPathname] = useState(() => {
    if (window.location.pathname === "/") {
      window.history.replaceState({}, "", "/resumen");
      return "/resumen";
    }
    return window.location.pathname;
  });
  const [search, setSearch] = useState(() => window.location.search);

  const navigate = useCallback(
    (path: string, options?: { replace?: boolean }) => {
      const target = new URL(path, window.location.origin);
      if (
        target.pathname === window.location.pathname &&
        target.search === window.location.search
      ) return;
      window.history[options?.replace ? "replaceState" : "pushState"]({}, "", target);
      setPathname(target.pathname);
      setSearch(target.search);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [],
  );

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
      setSearch(window.location.search);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const value = useMemo(
    () => ({ pathname, search, navigate }),
    [navigate, pathname, search],
  );
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

// Provider and hook intentionally share this small application boundary.
// eslint-disable-next-line react-refresh/only-export-components
export function useAppRouter() {
  const value = useContext(RouterContext);
  if (!value) throw new Error("useAppRouter requiere AppRouter.");
  return value;
}
