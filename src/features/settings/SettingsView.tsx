import {
  Building2,
  CreditCard,
  FileText,
  Globe2,
  MessageCircle,
  ShieldCheck,
  Target,
  Users,
} from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import { ApiClientPanel } from "./ApiClientPanel";
import { MfaPanel } from "./MfaPanel";
import { TeamPanel } from "./TeamPanel";
import { PrivacyPanel } from "./PrivacyPanel";
import { ThemePanel } from "./ThemePanel";
import { PilotOnboardingPanel } from "./PilotOnboardingPanel";

export function SettingsView({
  onReset,
  onOpenVision,
}: {
  onReset: () => Promise<void>;
  onOpenVision: () => void;
}) {
  const { region, runtime, subscription, organizationMemberCount, today } =
    useCobraClaroSession();
  const { syncTaxDocuments } = useCobraClaroOperations();
  const price = new Intl.NumberFormat(region.locale, {
    style: "currency",
    currency: subscription.currency,
  }).format(
    subscription.monthlyPriceMinor /
      10 ** subscription.currencyFractionDigits,
  );
  return (
    <div className="settings-grid">
      <PilotOnboardingPanel
        runtime={runtime}
        region={region.dataRegion}
      />
      {[
        {
          icon: Building2,
          title: "Empresa",
          description: "Datos fiscales, moneda y preferencias generales.",
          state: `${region.countryCode} · ${region.currency}`,
        },
        {
          icon: Globe2,
          title: "Región y privacidad",
          description: `${region.timezone} · retención ${region.retentionDays} días.`,
          state: region.dataRegion,
        },
        {
          icon: MessageCircle,
          title: "WhatsApp Business",
          description: "Conecta tu número oficial y administra plantillas.",
          state: "Modo demo",
        },
        {
          icon: FileText,
          title: "Integración tributaria",
          description: "Sincroniza documentos mediante un adaptador reemplazable.",
          state: region.taxProvider,
          onClick: async () => {
            if (runtime !== "supabase") {
              window.alert(
                "La sincronización requiere el runtime autoritativo.",
              );
              return;
            }
            try {
              const result = await syncTaxDocuments(
                `${today.slice(0, 8)}01`,
                today,
              );
              window.alert(
                `Sincronización encolada: ${result.jobId.slice(0, 8)}.`,
              );
            } catch (cause) {
              window.alert(
                cause instanceof Error
                  ? cause.message
                  : "No se pudo encolar la sincronización.",
              );
            }
          },
        },
        {
          icon: Users,
          title: "Equipo y permisos",
          description: "Administra vendedores y niveles de acceso.",
          state: `${organizationMemberCount} ${
            organizationMemberCount === 1 ? "usuario" : "usuarios"
          }`,
        },
      ].map((item) => (
        <article className="setting-card" key={item.title}>
          <div className="setting-icon">
            <item.icon size={22} />
          </div>
          <div>
            <h3>{item.title}</h3>
            <p>{item.description}</p>
          </div>
          <button onClick={"onClick" in item ? item.onClick : undefined}>
            {item.state}
          </button>
        </article>
      ))}
      <ApiClientPanel />
      <MfaPanel />
      <TeamPanel />
      <ThemePanel />
      <PrivacyPanel />
      <article className="setting-card">
        <div className="setting-icon">
          <Target size={22} />
        </div>
        <div>
          <h3>Visión del producto</h3>
          <p>
            Consulta la hoja de ruta estratégica sin mezclarla con la operación
            diaria.
          </p>
        </div>
        <button onClick={onOpenVision}>Abrir Meta 2031</button>
      </article>
      <article className="setting-card">
        <div className="setting-icon">
          <CreditCard size={22} />
        </div>
        <div>
          <h3>Plan {subscription.planName}</h3>
          <p>
            {price} al mes · Hasta{" "}
            {subscription.entitlements.invoicesPerMonth.toLocaleString(
              region.locale,
            )}{" "}
            facturas y {subscription.entitlements.users} usuarios.
          </p>
        </div>
        <button
          onClick={() =>
            window.alert(
              "El autoservicio de cobro se habilita al configurar el adaptador de facturación.",
            )
          }
        >
          Administrar plan
        </button>
      </article>
      {runtime === "local" && (
        <article className="setting-card danger-setting">
          <div className="setting-icon">
            <ShieldCheck size={22} />
          </div>
          <div>
            <h3>Restablecer piloto</h3>
            <p>Recupera las facturas, pagos y promesas de demostración.</p>
          </div>
          <button
            onClick={async () => {
              if (
                window.confirm(
                  "¿Restablecer todos los datos locales del piloto?",
                )
              ) {
                await onReset();
              }
            }}
          >
            Restablecer datos
          </button>
        </article>
      )}
    </div>
  );
}
