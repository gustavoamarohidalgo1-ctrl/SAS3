import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CapabilityBoundary,
  CapabilityLoadFailure,
} from "./CapabilityBoundary";

describe("CapabilityBoundary", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("convierte un error de módulo en un estado aislado", () => {
    expect(
      CapabilityBoundary.getDerivedStateFromError(),
    ).toEqual({ failed: true });
  });

  it("ofrece recuperación accesible sin cerrar la sesión", () => {
    const retry = vi.fn();
    const html = renderToStaticMarkup(
      <CapabilityLoadFailure onRetry={retry} />,
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain("Tu sesión continúa activa");
    expect(html).toContain("Reintentar");
  });

  it("emite telemetría mínima sin detalles del error ni del tenant", () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal("window", { dispatchEvent });
    const boundary = new CapabilityBoundary({
      capability: "portfolio",
      children: null,
    });

    boundary.componentDidCatch();

    const event = dispatchEvent.mock.calls[0]?.[0] as CustomEvent;
    expect(event.type).toBe("cobraclaro:capability-error");
    expect(event.detail).toEqual({ capability: "portfolio" });
    expect(JSON.stringify(event.detail)).not.toMatch(
      /error|url|organization|tenant|client/i,
    );
  });
});
