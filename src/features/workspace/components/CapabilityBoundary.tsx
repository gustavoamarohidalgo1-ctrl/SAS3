import { Component, type ReactNode } from "react";
import type { ViewName } from "../../../app/view";

type CapabilityBoundaryProps = {
  capability: ViewName;
  children: ReactNode;
  onRetry?: () => void;
};

type CapabilityBoundaryState = {
  failed: boolean;
};

export function CapabilityLoadFailure({
  onRetry,
}: {
  onRetry: () => void;
}) {
  return (
    <section className="panel advanced-empty" role="alert">
      <strong>No pudimos abrir este módulo.</strong>
      <span>
        Tu sesión continúa activa. Reintenta para descargar una copia válida.
      </span>
      <button type="button" className="primary-button" onClick={onRetry}>
        Reintentar
      </button>
    </section>
  );
}

export class CapabilityBoundary extends Component<
  CapabilityBoundaryProps,
  CapabilityBoundaryState
> {
  state: CapabilityBoundaryState = { failed: false };

  static getDerivedStateFromError(): CapabilityBoundaryState {
    return { failed: true };
  }

  componentDidCatch() {
    window.dispatchEvent(
      new CustomEvent("cobraclaro:capability-error", {
        detail: { capability: this.props.capability },
      }),
    );
  }

  private retry = () => {
    if (this.props.onRetry) {
      this.props.onRetry();
      return;
    }
    window.location.reload();
  };

  render() {
    if (this.state.failed) {
      return <CapabilityLoadFailure onRetry={this.retry} />;
    }
    return this.props.children;
  }
}
