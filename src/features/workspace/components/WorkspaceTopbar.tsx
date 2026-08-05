import { useEffect, useRef, useState } from "react";
import {
  Bell,
  FileText,
  LogOut,
  Menu,
  Plus,
  Search,
  ShieldCheck,
  ShoppingCart,
  UserRound,
  WifiOff,
  Zap,
  X,
} from "lucide-react";
import type {
  WorkspaceNotification,
  WorkspaceSearchResult,
} from "../../../domain/models";
import { scopedStorageKey, usePersistenceScope } from "../../../shared/hooks/PersistenceScopeContext";

export interface WorkspaceCommand {
  id: string;
  label: string;
  detail: string;
  run: () => void;
  defaultShortcut?: string;
  group?: "Navegación" | "Creación" | "Datos";
}

const resultIcons = {
  client: UserRound,
  invoice: FileText,
  order: ShoppingCart,
  audit: ShieldCheck,
} as const;

// Coordinates search, commands, connectivity and notifications in one landmark.
// eslint-disable-next-line complexity
export function Topbar({
  openMenu,
  onNewInvoice,
  onLogout,
  search,
  onSearch,
  contextLabel,
  searchWorkspace,
  notifications = [],
  onSelectResult,
  onNotificationState,
  commands = [],
}: {
  openMenu: () => void;
  onNewInvoice: () => void;
  onLogout: () => void;
  search: string;
  onSearch: (value: string) => void;
  contextLabel?: string;
  searchWorkspace?: (query: string) => Promise<WorkspaceSearchResult[]>;
  notifications?: WorkspaceNotification[];
  onSelectResult?: (result: WorkspaceSearchResult) => void;
  onNotificationState?: (
    id: string,
    state: "read" | "dismiss",
  ) => Promise<void>;
  commands?: WorkspaceCommand[];
}) {
  const shortcutsKey = scopedStorageKey("cobraclaro:shortcuts", usePersistenceScope());
  const recentCommandsKey = `${shortcutsKey}:recent`;
  const searchRef = useRef<HTMLInputElement>(null);
  const [results, setResults] = useState<WorkspaceSearchResult[]>([]);
  const [resultsQuery, setResultsQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const [readLocally, setReadLocally] = useState<Set<string>>(() => new Set());
  const [online, setOnline] = useState(() => navigator.onLine);
  const [searchFocused, setSearchFocused] = useState(false);
  const [activeResult, setActiveResult] = useState(0);
  const [notificationFilter, setNotificationFilter] = useState<"all" | "unread" | "critical" | "archive">("all");
  const [recentCommandIds, setRecentCommandIds] = useState<string[]>(() => {
    try { return JSON.parse(window.localStorage?.getItem(recentCommandsKey) ?? "[]"); }
    catch { return []; }
  });
  const visibleNotifications = notifications.filter((item) => !dismissed.has(item.id));
  const unread = visibleNotifications.filter((item) =>
    !item.readAt && !readLocally.has(item.id),
  ).length;
  const normalizedSearch = search.trim();
  const visibleResults = resultsQuery === normalizedSearch ? results : [];
  const commandPaletteOpen = (searchFocused && commands.length > 0) || Boolean(
    normalizedSearch.length >= 2 && searchWorkspace &&
    (searchFocused || searching || visibleResults.length),
  );
  const matchingCommands = commands.filter((command) => !normalizedSearch ||
    `${command.label} ${command.detail}`.toLowerCase().includes(normalizedSearch.toLowerCase()))
    .sort((left, right) => {
      if (normalizedSearch) return 0;
      const leftIndex = recentCommandIds.indexOf(left.id);
      const rightIndex = recentCommandIds.indexOf(right.id);
      return (leftIndex < 0 ? 999 : leftIndex) - (rightIndex < 0 ? 999 : rightIndex);
    });
  const paletteItems = [
    ...matchingCommands.map((command) => ({ kind: "command" as const, command })),
    ...visibleResults.map((result) => ({ kind: "result" as const, result })),
  ];
  const filteredNotifications = notifications.filter((item) => {
    if (notificationFilter === "archive") return dismissed.has(item.id);
    if (dismissed.has(item.id)) return false;
    if (notificationFilter === "critical") return item.severity === "critical";
    if (notificationFilter === "unread") return !item.readAt && !readLocally.has(item.id);
    return true;
  }).sort((left, right) => {
    const priority = { critical: 3, warning: 2, info: 1 } as const;
    const severity = priority[right.severity] - priority[left.severity];
    return severity || right.createdAt.localeCompare(left.createdAt);
  });

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape" && document.activeElement === searchRef.current) {
        onSearch("");
        setResults([]);
        searchRef.current?.blur();
      }
      if (event.altKey && !event.metaKey && !event.ctrlKey) {
        const shortcuts = (() => {
          try { return JSON.parse(window.localStorage?.getItem(shortcutsKey) ?? "{}"); }
          catch { return {}; }
        })() as Record<string, string>;
        const command = commands.find((item) =>
          (shortcuts[item.id] ?? item.defaultShortcut)?.toLowerCase() === event.key.toLowerCase());
        if (command) { event.preventDefault(); command.run(); }
      }
    };
    window.addEventListener("keydown", focusSearch);
    const focusFromAction = () => searchRef.current?.focus();
    window.addEventListener("cobraclaro:focus-search", focusFromAction);
    return () => {
      window.removeEventListener("keydown", focusSearch);
      window.removeEventListener("cobraclaro:focus-search", focusFromAction);
    };
  }, [commands, onSearch, shortcutsKey]);

  useEffect(() => {
    const updateConnection = () => setOnline(navigator.onLine);
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
    };
  }, []);

  useEffect(() => {
    const query = search.trim();
    if (query.length < 2 || !searchWorkspace) {
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setSearching(true);
      void searchWorkspace(query)
        .then((next) => {
          if (active) {
            setResults(next.slice(0, 8));
            setResultsQuery(query);
          }
        })
        .catch(() => {
          if (active) setResults([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [search, searchWorkspace]);

  const clearSearch = () => {
    onSearch("");
    setResults([]);
    searchRef.current?.focus();
  };

  const selectPaletteItem = (index: number) => {
    const item = paletteItems[index];
    if (!item) return;
    if (item.kind === "command") {
      item.command.run();
      const next = [item.command.id, ...recentCommandIds.filter((id) => id !== item.command.id)].slice(0, 4);
      setRecentCommandIds(next);
      try { window.localStorage?.setItem(recentCommandsKey, JSON.stringify(next)); }
      catch { /* El historial reciente es opcional. */ }
    }
    else onSelectResult?.(item.result);
    clearSearch();
    searchRef.current?.blur();
  };

  const updateNotification = (id: string, state: "read" | "dismiss") => {
    if (state === "dismiss") {
      setDismissed((current) => new Set(current).add(id));
    } else {
      setReadLocally((current) => new Set(current).add(id));
    }
    void onNotificationState?.(id, state);
  };

  return (
    <header className="topbar">
      <div className="topbar-context">
        <button
          className="icon-button menu-button"
          onClick={openMenu}
          aria-label="Abrir menú"
        >
          <Menu size={22} />
        </button>
        <div>
          <span className="topbar-eyebrow"><i /> Espacio de trabajo</span>
          <strong>{contextLabel ?? "Resumen"}</strong>
        </div>
      </div>
      <div className="top-search">
        <Search size={18} />
        <input
          ref={searchRef}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          onKeyDown={(event) => {
            if (!commandPaletteOpen || !paletteItems.length) return;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveResult((current) => (current + 1) % paletteItems.length);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveResult((current) => (current - 1 + paletteItems.length) % paletteItems.length);
            } else if (event.key === "Enter") {
              event.preventDefault();
              selectPaletteItem(Math.min(activeResult, paletteItems.length - 1));
            }
          }}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => window.setTimeout(() => {
            setSearchFocused(false); setResultsQuery("");
          }, 120)}
          placeholder="Buscar cliente, RUC o factura..."
          aria-label="Buscar cliente, RUC o factura"
          aria-keyshortcuts="Meta+K Control+K"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={commandPaletteOpen}
          aria-controls="workspace-search-results"
          aria-activedescendant={commandPaletteOpen && paletteItems.length
            ? `workspace-result-${Math.min(activeResult, paletteItems.length - 1)}` : undefined}
        />
        {search ? (
          <button
            type="button"
            className="search-clear"
            onClick={clearSearch}
            aria-label="Limpiar búsqueda"
          >
            <X size={15} />
          </button>
        ) : (
          <kbd>⌘ K</kbd>
        )}
        {commandPaletteOpen && (
          <div className="command-results">
            <div className="command-results-heading">
              <span>{search.trim() ? "Comandos y resultados" : "Acciones rápidas"}</span>
              <kbd>ESC</kbd>
            </div>
            <div id="workspace-search-results" role="listbox" aria-label="Resultados globales">
            {matchingCommands.map((command, index) => <button role="option"
                id={`workspace-result-${index}`} aria-selected={activeResult === index}
                className={activeResult === index ? "active" : undefined}
                key={`command:${command.id}`} onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveResult(index)}
                onClick={() => selectPaletteItem(index)}>
                <span className="command-result-icon command"><Zap size={16} /></span>
                <span><strong>{command.label}</strong><small>{command.detail}</small></span>
                <em>{command.group ?? (command.defaultShortcut ? `Alt+${command.defaultShortcut}` : "acción")}</em>
              </button>)}
            {visibleResults.map((result, resultIndex) => {
              const Icon = resultIcons[result.kind];
              const index = matchingCommands.length + resultIndex;
              return (
                <button
                  role="option"
                  id={`workspace-result-${index}`}
                  aria-selected={activeResult === index}
                  className={activeResult === index ? "active" : undefined}
                  key={result.key}
                  onMouseEnter={() => setActiveResult(index)}
                  onClick={() => selectPaletteItem(index)}
                >
                  <span className={`command-result-icon ${result.kind}`}>
                    <Icon size={16} />
                  </span>
                  <span>
                    <strong>{result.title}</strong>
                    <small>{result.detail}</small>
                  </span>
                  <em>{result.kind}</em>
                </button>
              );
            })}
            </div>
            {!searching && !visibleResults.length && search.trim().length >= 2 && (
              <p>Sin coincidencias para “{search.trim()}”.</p>
            )}
            {searching && <p>Buscando en el espacio de trabajo…</p>}
          </div>
        )}
      </div>
      <div className="top-actions">
        <div
          className={`workspace-status ${online ? "" : "offline"}`}
          aria-label={online ? "Sistema operativo" : "Sin conexión"}
        >
          {online ? <span /> : <WifiOff size={13} />}
          {online ? "Operativo" : "Sin conexión"}
        </div>
        <div className="notification-center">
          <button
            className="icon-button notification-trigger"
            aria-label={`Notificaciones${unread ? `, ${unread} sin leer` : ""}`}
            aria-expanded={notificationsOpen}
            onClick={() => setNotificationsOpen((open) => !open)}
          >
            <Bell size={18} />
            {unread > 0 && <span>{Math.min(9, unread)}</span>}
          </button>
          {notificationsOpen && (
            <div className="notification-popover">
              <div>
                <strong>Centro de alertas</strong>
                <small>{unread ? `${unread} pendientes` : "Todo revisado"}</small>
              </div>
              <div className="notification-filters" role="group" aria-label="Filtrar alertas">
                {(["all", "unread", "critical", "archive"] as const).map((filter) => (
                  <button key={filter} className={notificationFilter === filter ? "active" : ""}
                    aria-pressed={notificationFilter === filter}
                    onClick={() => setNotificationFilter(filter)}>
                    {filter === "all" ? "Todas" : filter === "unread" ? "Nuevas" :
                      filter === "critical" ? "Críticas" : "Historial"}
                  </button>
                ))}
              </div>
              {filteredNotifications.slice(0, 8).map((notification) => (
                <article className={notification.severity} key={notification.id}>
                  <span />
                  <button className="notification-content" onClick={() =>
                    updateNotification(notification.id, "read")}>
                    <strong>{notification.title}</strong>
                    <small>{notification.detail}</small>
                    <time>{new Intl.DateTimeFormat("es", { dateStyle: "short", timeStyle: "short" })
                      .format(new Date(notification.createdAt))}</time>
                  </button>
                  {notificationFilter !== "archive" && <button
                    aria-label={`Descartar ${notification.title}`}
                    onClick={() => updateNotification(notification.id, "dismiss")}
                  >
                    <X size={14} />
                  </button>}
                </article>
              ))}
              {!filteredNotifications.length && (
                <p>{notificationFilter === "archive" ? "El historial está vacío." : "No hay alertas en este filtro."}</p>
              )}
              {notificationFilter !== "archive" && visibleNotifications.some((item) =>
                !item.readAt && !readLocally.has(item.id),
              ) && (
                <button
                  className="notification-read-all"
                  onClick={() => visibleNotifications
                    .filter((item) => !item.readAt && !readLocally.has(item.id))
                    .forEach((item) => updateNotification(item.id, "read"))}
                >
                  Marcar todo como leído
                </button>
              )}
            </div>
          )}
        </div>
        <button
          className="icon-button help-button"
          onClick={onLogout}
          title="Cerrar sesión"
          aria-label="Cerrar sesión"
        >
          <LogOut size={19} />
        </button>
        <button
          className="primary-button topbar-primary-action"
          onClick={onNewInvoice}
          aria-label="Nueva factura"
        >
          <Plus size={18} />
          <span>Nueva factura</span>
        </button>
      </div>
    </header>
  );
}
