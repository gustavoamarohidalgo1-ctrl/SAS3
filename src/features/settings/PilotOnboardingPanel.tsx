import { useMemo, useState } from "react";
import { CheckCircle2, ClipboardCheck, Stethoscope } from "lucide-react";
import { buildEnvironment } from "../../config/env";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";

const baseStorageKey = "cobraclaro.pilot-onboarding.v1";

const onboardingSteps = [
  {
    id: "organization",
    label: "Confirmé país, moneda, zona horaria y residencia de datos.",
  },
  {
    id: "portfolio",
    label: "Importé y revisé una muestra autorizada de clientes y facturas.",
  },
  {
    id: "team",
    label: "Invité al equipo mínimo y validé sus permisos.",
  },
  {
    id: "mfa",
    label: "Activé MFA para los administradores.",
  },
  {
    id: "providers",
    label: "Probé los proveedores requeridos en su entorno sandbox.",
  },
  {
    id: "simulation",
    label: "Ejecuté una simulación sin enviar mensajes ni generar pagos reales.",
  },
] as const;

type StepId = (typeof onboardingSteps)[number]["id"];

function readCompleted(storageKey: string): StepId[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(value)) return [];
    const known = new Set(onboardingSteps.map((step) => step.id));
    return value.filter(
      (item): item is StepId =>
        typeof item === "string" && known.has(item as StepId),
    );
  } catch {
    return [];
  }
}

export function PilotOnboardingPanel({
  runtime,
  region,
  releaseId = buildEnvironment.releaseId ?? "development",
}: {
  runtime: "local" | "supabase";
  region: string;
  releaseId?: string;
}) {
  const storageKey = scopedStorageKey(baseStorageKey, usePersistenceScope());
  const [completed, setCompleted] = useState<StepId[]>(() => readCompleted(storageKey));
  const [online, setOnline] = useState(() => navigator.onLine);
  const completedSet = useMemo(() => new Set(completed), [completed]);
  const percentage = Math.round(
    (completed.length / onboardingSteps.length) * 100,
  );

  function toggle(stepId: StepId) {
    const next = completedSet.has(stepId)
      ? completed.filter((item) => item !== stepId)
      : [...completed, stepId];
    try { window.localStorage.setItem(storageKey, JSON.stringify(next)); }
    catch { /* La lista continúa disponible durante la sesión. */ }
    setCompleted(next);
  }

  return (
    <>
      <section className="settings-wide-card onboarding-panel">
        <div className="advanced-heading">
          <div>
            <span className="eyebrow">PREPARACIÓN DEL PILOTO</span>
            <h2>Lista de habilitación responsable</h2>
          </div>
          <strong aria-label={`${percentage}% completado`}>
            {percentage}%
          </strong>
        </div>
        <progress
          aria-label="Progreso de preparación del piloto"
          max={onboardingSteps.length}
          value={completed.length}
        />
        <p className="settings-helper">
          Esta lista registra confirmaciones del operador; no sustituye los
          gates técnicos ni constituye evidencia productiva.
        </p>
        <div className="onboarding-steps">
          {onboardingSteps.map((step) => (
            <label key={step.id}>
              <input
                checked={completedSet.has(step.id)}
                onChange={() => toggle(step.id)}
                type="checkbox"
              />
              <span>{step.label}</span>
              {completedSet.has(step.id) && (
                <CheckCircle2 aria-hidden="true" size={17} />
              )}
            </label>
          ))}
        </div>
      </section>

      <section className="settings-wide-card diagnostics-panel">
        <div className="advanced-heading">
          <div>
            <span className="eyebrow">DIAGNÓSTICO SEGURO</span>
            <h2>Contexto de ejecución</h2>
          </div>
          <Stethoscope aria-hidden="true" size={22} />
        </div>
        <dl>
          <div><dt>Runtime</dt><dd>{runtime}</dd></div>
          <div><dt>Región</dt><dd>{region}</dd></div>
          <div><dt>Release</dt><dd>{releaseId}</dd></div>
          <div><dt>Red</dt><dd>{online ? "disponible" : "sin conexión"}</dd></div>
        </dl>
        <button
          className="outline-action"
          onClick={() => setOnline(navigator.onLine)}
          type="button"
        >
          <ClipboardCheck aria-hidden="true" size={16} />
          Actualizar diagnóstico
        </button>
      </section>
    </>
  );
}
