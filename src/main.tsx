import { StrictMode, createElement } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import "./styles/workspace-refresh.css";
import "./styles/professional-workspace.css";
import "./styles/workspace-theme.css";
import "./styles/fintech-premium.css";
import "./styles/design-refinement.css";
import "./styles/feature-polish.css";
import {
  assertDemoDeploymentAllowed,
  runtimeConfig,
} from "./app/runtimeConfig";
import { buildEnvironment } from "./config/env";
import { reportStartupFailure } from "./app/startupDiagnostics";
import { applyTheme, loadTheme } from "./shared/lib/theme";
import { I18nProvider } from "./shared/i18n/I18nContext";

const releaseId = buildEnvironment.releaseId ?? "development";
applyTheme(loadTheme());
const root = createRoot(document.getElementById("root")!);
if (window.location.pathname === "/pago") {
  void import("./features/portal/PublicCustomerPortalApp").then(
    ({ PublicCustomerPortalApp }) => {
      root.render(
        createElement(
          StrictMode,
          null,
          createElement(PublicCustomerPortalApp),
        ),
      );
    },
  );
} else {
  void Promise.all([
    import("./App"),
    import("./application/providers/CobraClaroProvider"),
    import("./infrastructure/runtime/createCobraClaroRuntime"),
    import("./app/telemetry/installCapabilityTelemetry"),
    import("./app/telemetry/installWebVitalsTelemetry"),
    import("./app/release/installStaleReleaseRecovery"),
  ]).then(([
    { default: App },
    { CobraClaroProvider },
    { createCobraClaroRuntime },
    { installCapabilityTelemetry },
    { installWebVitalsTelemetry },
    { installStaleReleaseRecovery },
  ]) => {
    assertDemoDeploymentAllowed({
      mode: runtimeConfig.applicationMode,
      productionBuild: buildEnvironment.production,
      hostname: window.location.hostname,
      explicitlyAllowed: buildEnvironment.allowDeployedDemo,
    });
    const runtime = createCobraClaroRuntime(
      undefined,
      undefined,
      releaseId,
      undefined,
      runtimeConfig.applicationMode,
    );
    installCapabilityTelemetry(runtime.telemetryGateway);
    installWebVitalsTelemetry(runtime.telemetryGateway);
    installStaleReleaseRecovery({ releaseId });
    root.render(
      <StrictMode>
        {/* Locale fijo "es" por ahora: la detección desde el navegador o el
            perfil de la organización es trabajo futuro (ver
            shared/i18n/I18nContext.tsx). */}
        <I18nProvider locale="es">
          <CobraClaroProvider runtime={runtime}>
            <App />
          </CobraClaroProvider>
        </I18nProvider>
      </StrictMode>,
    );
  }).catch((cause: unknown) => {
    const diagnostic = reportStartupFailure(cause, {
      releaseId,
      applicationMode: runtimeConfig.applicationMode,
      dataRegion: buildEnvironment.dataRegion ?? "unconfigured",
    });
    root.render(
      <main className="login-page">
        <section className="login-card" role="alert">
          <h1>Configuración incompleta</h1>
          <p>La aplicación no puede iniciar de forma segura.</p>
          <small>Código de diagnóstico: {diagnostic.code}</small>
        </section>
      </main>,
    );
  });
}

if ("serviceWorker" in navigator && buildEnvironment.production) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register(`/sw.js?release=${encodeURIComponent(releaseId)}`, {
        type: "module",
      })
      .catch(() => {
        // La aplicación continúa en línea si el navegador rechaza el worker.
      });
  });
}
