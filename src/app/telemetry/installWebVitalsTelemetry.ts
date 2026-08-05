import type { OperationalTelemetryGateway } from "../../domain/contracts/OperationalTelemetryGateway";

export const supportedMetrics = new Set(["CLS", "INP", "LCP"]);
export const webVitalsStorageKey = "cobraclaro:web-vitals";
export const webVitalEvent = "cobraclaro:web-vital";

export interface WorkspaceWebVital {
  name: "CLS" | "INP" | "LCP";
  value: number;
  rating: "good" | "needs-improvement" | "poor";
  navigationType: string;
  capability: string;
}

function currentCapability() {
  const segment = window.location.pathname.split("/").filter(Boolean)[0];
  const routes: Record<string, string> = {
    resumen: "dashboard", cartera: "portfolio", clientes: "clients",
    comercial: "commercial", mensajes: "messages", operacion: "operations",
    estrategias: "automation", resultados: "analytics", "meta-2031": "vision",
    configuracion: "settings", portal: "portal",
  };
  return segment ? routes[segment] ?? "dashboard" : "dashboard";
}

export function installWebVitalsTelemetry(
  gateway: OperationalTelemetryGateway,
) {
  const report = (metric: {
    name: string;
    value: number;
    rating: "good" | "needs-improvement" | "poor";
    navigationType: string;
  }) => {
    if (!supportedMetrics.has(metric.name)) return;
    const value: WorkspaceWebVital = {
      name: metric.name as "CLS" | "INP" | "LCP",
      value: metric.value,
      rating: metric.rating,
      navigationType: metric.navigationType,
      capability: currentCapability(),
    };
    try {
      const current = JSON.parse(sessionStorage.getItem(webVitalsStorageKey) ?? "{}");
      sessionStorage.setItem(webVitalsStorageKey, JSON.stringify({ ...current, [value.name]: value }));
      window.dispatchEvent(new CustomEvent(webVitalEvent, { detail: value }));
    } catch { /* La observabilidad local también es best effort. */ }
    void gateway.recordWebVital?.(value).catch(() => {
      // La medición nunca debe afectar la experiencia de la aplicación.
    });
  };
  void import("web-vitals").then(({ onCLS, onINP, onLCP }) => {
    onCLS(report);
    onINP(report);
    onLCP(report);
  }).catch(() => {
    // Los Web Vitals son observabilidad best effort.
  });
}
