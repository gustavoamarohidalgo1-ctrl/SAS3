import type { OperationalTelemetryGateway } from "../../domain/contracts/OperationalTelemetryGateway";

export const supportedMetrics = new Set(["CLS", "INP", "LCP"]);

function currentCapability() {
  const segment = window.location.pathname.split("/").filter(Boolean)[0];
  const supported = new Set([
    "portfolio", "clients", "messages", "operations", "automation",
    "analytics", "vision", "settings", "portal",
  ]);
  return segment && supported.has(segment) ? segment : "dashboard";
}

export function installWebVitalsTelemetry(
  gateway: OperationalTelemetryGateway,
) {
  if (!gateway.recordWebVital) return;
  const report = (metric: {
    name: string;
    value: number;
    rating: "good" | "needs-improvement" | "poor";
    navigationType: string;
  }) => {
    if (!supportedMetrics.has(metric.name)) return;
    void gateway.recordWebVital?.({
      name: metric.name as "CLS" | "INP" | "LCP",
      value: metric.value,
      rating: metric.rating,
      navigationType: metric.navigationType,
      capability: currentCapability(),
    }).catch(() => {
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
