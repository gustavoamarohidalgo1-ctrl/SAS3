import { Check, Clock3, Sparkles } from "lucide-react";
import { useOnboardingCapability } from "../../../application/providers/CobraClaroCapabilities";

export function OnboardingProgress() {
  const {
    invoices,
    clients,
    payments,
    promises,
    messageEvents,
    whatsappConnected,
  } = useOnboardingCapability();
  const steps = [
    ["Empresa creada", true],
    ["Clientes cargados", clients.length > 0],
    ["Cartera importada", invoices.length > 0],
    [
      "Primera gestión realizada",
      payments.length > 0 || promises.length > 0 || messageEvents.length > 0,
    ],
    ["WhatsApp conectado", whatsappConnected],
  ] as const;
  const complete = steps.filter(([, done]) => done).length;

  return (
    <section className="onboarding-card">
      <div>
        <Sparkles size={20} />
        <span>
          <strong>Configura tu piloto</strong>
          <small>
            {complete} de {steps.length} pasos completados
          </small>
        </span>
      </div>
      <div className="onboarding-steps">
        {steps.map(([label, done]) => (
          <span className={done ? "done" : ""} key={label}>
            {done ? <Check size={13} /> : <Clock3 size={13} />}
            {label}
          </span>
        ))}
      </div>
      <progress
        className="onboarding-progress"
        aria-label="Progreso de configuración"
        max={steps.length}
        value={complete}
      />
    </section>
  );
}
