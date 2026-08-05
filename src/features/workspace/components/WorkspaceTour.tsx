import { useEffect, useState } from "react";
import { ArrowRight, Sparkles, X } from "lucide-react";
import type { MemberRole } from "../../../domain/models";
import { scopedStorageKey, usePersistenceScope } from "../../../shared/hooks/PersistenceScopeContext";

const commonSteps = [
  ["Busca sin perder contexto", "Usa ⌘/Ctrl + K para encontrar clientes, facturas y comandos."],
  ["Prioriza el día", "Resumen explica qué cuentas requieren atención y por qué."],
  ["Trabaja con seguridad", "Las operaciones masivas requieren revisión y pueden aplazarse."],
] as const;

export function WorkspaceTour({ role }: { role: MemberRole }) {
  const tourCompletedKey = scopedStorageKey("cobraclaro:tour-completed", usePersistenceScope());
  const [step, setStep] = useState<number>();
  useEffect(() => {
    const start = () => setStep(0);
    window.addEventListener("cobraclaro:start-tour", start);
    return () => window.removeEventListener("cobraclaro:start-tour", start);
  }, []);
  if (step === undefined) return null;
  const roleStep = role === "sales"
    ? ["Decide crédito con contexto", "Revisa riesgo y crédito disponible antes de prometer una venta."]
    : role === "collector"
      ? ["Cierra seguimientos", "La agenda reúne llamadas, promesas y disputas pendientes."]
      : ["Gobierna la operación", "Configuración reúne equipo, seguridad, auditoría y retención."];
  const steps = [...commonSteps, roleStep] as Array<readonly [string, string]>;
  return <div className="workspace-tour" role="dialog" aria-modal="true" aria-labelledby="tour-title">
    <div><span className="tour-icon"><Sparkles /></span>
      <button aria-label="Cerrar recorrido" onClick={() => setStep(undefined)}><X size={17} /></button>
      <small>PASO {step + 1} DE {steps.length}</small>
      <h2 id="tour-title">{steps[step][0]}</h2><p>{steps[step][1]}</p>
      <footer><button onClick={() => setStep(undefined)}>Omitir</button>
        <button className="primary-button" onClick={() => {
          if (step === steps.length - 1) {
            try { window.localStorage?.setItem(tourCompletedKey, role); } catch { /* opcional */ }
            setStep(undefined);
          } else setStep(step + 1);
        }}>{step === steps.length - 1 ? "Finalizar" : "Siguiente"}<ArrowRight size={15} /></button></footer>
    </div>
  </div>;
}
