import { Search } from "lucide-react";

export function TaskAgendaToolbar({ search, priority, onSearch, onPriority }: {
  search: string;
  priority: string;
  onSearch: (value: string) => void;
  onPriority: (value: string) => void;
}) {
  return <div className="task-agenda-toolbar"><label><Search size={15} />
    <input aria-label="Buscar tareas" value={search}
      onChange={(event) => onSearch(event.target.value)} placeholder="Buscar cliente o acción…" /></label>
    <select aria-label="Filtrar tareas por prioridad" value={priority}
      onChange={(event) => onPriority(event.target.value)}>
      <option value="all">Todas las prioridades</option><option value="alta">Alta</option>
      <option value="media">Media</option><option value="baja">Baja</option>
    </select></div>;
}
