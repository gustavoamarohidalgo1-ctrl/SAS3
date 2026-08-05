import { Check, ChevronDown, ChevronUp, Clock3, Sparkles } from "lucide-react";

export function OnboardingProgressView({
  steps,
  collapsed,
  onToggle,
}: {
  steps: ReadonlyArray<readonly [string, boolean]>;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const complete = steps.filter(([, done]) => done).length;
  return (
    <section className={`onboarding-card ${collapsed ? "collapsed" : ""}`}>
      <div className="onboarding-heading">
        <Sparkles size={20} />
        <span>
          <strong>Configura tu piloto</strong>
          <small>{complete} de {steps.length} pasos completados</small>
        </span>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Mostrar guía del piloto" : "Ocultar guía del piloto"}
        >
          {collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
      </div>
      {!collapsed && (
        <div className="onboarding-steps">
          {steps.map(([label, done]) => (
            <span className={done ? "done" : ""} key={label}>
              {done ? <Check size={13} /> : <Clock3 size={13} />}
              {label}
            </span>
          ))}
        </div>
      )}
      <progress
        className="onboarding-progress"
        aria-label="Progreso de configuración"
        max={steps.length}
        value={complete}
      />
    </section>
  );
}
