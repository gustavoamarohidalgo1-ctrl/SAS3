import { useState } from "react";
import { useOnboardingCapability } from
  "../../../application/providers/CobraClaroCapabilities";
import { OnboardingProgressView } from "./OnboardingProgressView";

const storageKey = "cobraclaro:onboarding-collapsed";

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
    ["Primera gestión realizada",
      payments.length > 0 || promises.length > 0 || messageEvents.length > 0],
    ["WhatsApp conectado", whatsappConnected],
  ] as const;
  const [collapsed, setCollapsed] = useState(() => {
    try { return window.localStorage.getItem(storageKey) === "true"; } catch { return false; }
  });
  const setVisibility = () => {
    const next = !collapsed;
    setCollapsed(next);
    try { window.localStorage.setItem(storageKey, String(next)); } catch { /* opcional */ }
  };
  return <OnboardingProgressView
    steps={steps}
    collapsed={collapsed}
    onToggle={setVisibility}
  />;
}
