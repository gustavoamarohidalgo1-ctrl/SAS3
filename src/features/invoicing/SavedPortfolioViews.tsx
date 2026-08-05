import { useState } from "react";
import { Bookmark, Save, Trash2 } from "lucide-react";
import type { InvoiceTableColumns } from "./useInvoiceTablePreferences";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";

export type InvoiceSort = "due" | "amount-desc" | "delay-desc" | "client";
export interface SavedPortfolioView {
  id: string;
  name: string;
  search: string;
  status: string;
  sort: InvoiceSort;
  columns: InvoiceTableColumns;
  minAmount?: number;
  risk?: "all" | "healthy" | "watch" | "critical";
}

function readViews(storageKey: string): SavedPortfolioView[] {
  try {
    const parsed = JSON.parse(window.localStorage?.getItem(storageKey) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

export function SavedPortfolioViews({ current, onApply }: {
  current: Omit<SavedPortfolioView, "id" | "name">;
  onApply: (view: SavedPortfolioView) => void;
}) {
  const storageKey = scopedStorageKey(
    "cobraclaro:saved-portfolio-views",
    usePersistenceScope(),
  );
  const [views, setViews] = useState(() => readViews(storageKey));
  const [name, setName] = useState("");
  const persist = (next: SavedPortfolioView[]) => {
    setViews(next);
    try { window.localStorage?.setItem(storageKey, JSON.stringify(next)); }
    catch { /* La vista local es opcional. */ }
  };
  return <details className="saved-views-control">
    <summary><Bookmark size={15} /> Vistas</summary>
    <div>
      <strong>Vistas guardadas</strong>
      {views.map((view) => <div className="saved-view-row" key={view.id}>
        <button onClick={() => onApply(view)}>{view.name}</button>
        <button aria-label={`Eliminar vista ${view.name}`}
          onClick={() => persist(views.filter((item) => item.id !== view.id))}>
          <Trash2 size={14} />
        </button>
      </div>)}
      {!views.length && <small>Aún no guardaste combinaciones de filtros.</small>}
      <label>Nombre de la vista
        <input value={name} onChange={(event) => setName(event.target.value)}
          placeholder="Ej. Vencidas críticas" />
      </label>
      <button className="save-view" disabled={!name.trim()} onClick={() => {
        persist([...views, { id: crypto.randomUUID(), name: name.trim(), ...current }]);
        setName("");
      }}><Save size={14} /> Guardar vista actual</button>
    </div>
  </details>;
}
