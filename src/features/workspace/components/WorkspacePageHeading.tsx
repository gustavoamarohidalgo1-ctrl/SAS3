import { CircleAlert, CircleHelp, Clock3, Upload } from "lucide-react";
import type { NavigationItem } from "../../../app/navigation";
import type { ViewName } from "../../../app/view";
import type { WorkspaceRouteStatus } from "../workspaceNavigation";

export function WorkspacePageHeading({
  dateHeading,
  metadata,
  routeStatus,
  userName,
  view,
  onImport,
  updatedAt,
}: {
  dateHeading: string;
  metadata: NavigationItem;
  routeStatus: WorkspaceRouteStatus;
  userName: string;
  view: ViewName;
  onImport: () => void;
  updatedAt?: string;
}) {
  const title = routeStatus === "not-found"
    ? "Página no encontrada"
    : routeStatus === "disabled"
      ? "Capacidad no disponible"
      : view === "dashboard"
        ? `Buenos días, ${userName.split(/\s+/u)[0]}`
        : metadata.title;
  const description = routeStatus === "not-found"
    ? "Revisa la dirección o vuelve a una página disponible."
    : routeStatus === "disabled"
      ? "El alcance del piloto o tu plan no incluye esta página."
      : metadata.description;
  const HeadingIcon = routeStatus === "matched" ? metadata.icon : CircleAlert;
  const refreshed = updatedAt && Number.isFinite(new Date(updatedAt).valueOf())
    ? new Intl.DateTimeFormat(undefined, {
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(updatedAt))
    : undefined;
  return (
    <div className="page-heading">
      <div className="page-heading-copy">
        <span className="page-heading-icon" aria-hidden="true">
          <HeadingIcon size={20} />
        </span>
        <div className="page-heading-text">
          <p className="heading-date"><i /> {dateHeading}</p>
          <h1>{title}</h1>
          <span>{description}</span>
        </div>
      </div>
      {routeStatus === "matched" && <div className="page-heading-actions">
        {refreshed && <span className="data-freshness" title={updatedAt}>
          <Clock3 size={14} /> Actualizado {refreshed}
        </span>}
        <details className="contextual-help">
          <summary aria-label={`Ayuda para ${metadata.title}`}><CircleHelp size={17} /></summary>
          <div><strong>¿Qué puedes hacer aquí?</strong>
            <span>{metadata.description}</span>
            <small>Usa ⌘/Ctrl + K para localizar clientes y facturas desde cualquier sección.</small>
          </div>
        </details>
        {view === "portfolio" && (
          <button className="secondary-button" onClick={onImport}>
            <Upload size={17} /> Importar CSV
          </button>
        )}
      </div>}
    </div>
  );
}
