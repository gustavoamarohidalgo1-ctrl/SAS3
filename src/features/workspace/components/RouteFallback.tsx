import type { WorkspaceRouteStatus } from "../workspaceNavigation";

export function ViewLoading({ label = "módulo" }: { label?: string }) {
  return (
    <div className="panel view-skeleton" role="status" aria-live="polite"
      aria-label={`Cargando ${label}`}>
      <span className="skeleton-line short" />
      <span className="skeleton-line title" />
      <div className="skeleton-grid">
        <span /><span /><span />
      </div>
      <span className="sr-only">Cargando {label}. Preparando la capacidad seleccionada.</span>
    </div>
  );
}

export function DemoCapabilityNotice({ children }: { children: string }) {
  return (
    <div className="import-result warning" role="status">
      <strong>Vista demostrativa.</strong> {children}
    </div>
  );
}

export function RouteFallback({
  status,
  onContinue,
}: {
  status: Exclude<WorkspaceRouteStatus, "matched">;
  onContinue: () => void;
}) {
  const disabled = status === "disabled";
  return (
    <section className="panel advanced-empty" role="alert">
      <strong>
        {disabled ? "Capacidad no disponible" : "Página no encontrada"}
      </strong>
      <span>
        {disabled
          ? "Esta capacidad no forma parte del alcance habilitado para tu organización."
          : "La dirección solicitada no corresponde a una página de CobraClaro."}
      </span>
      <button className="primary-button" onClick={onContinue} type="button">
        Ir a una página disponible
      </button>
    </section>
  );
}
