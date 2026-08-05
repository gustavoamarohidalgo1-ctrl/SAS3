import { lazy, Suspense } from "react";
import {
  Building2,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import {
  settingsNavigation,
  type SettingsSection,
} from "./settingsNavigation";

const SettingsGeneralSection = lazy(async () => {
  const module = await import("./SettingsGeneralSection");
  return { default: module.SettingsGeneralSection };
});
const SettingsTeamSection = lazy(async () => {
  const module = await import("./SettingsTeamSection");
  return { default: module.SettingsTeamSection };
});
const SettingsSecuritySection = lazy(async () => {
  const module = await import("./SettingsSecuritySection");
  return { default: module.SettingsSecuritySection };
});
const SettingsPrivacySection = lazy(async () => {
  const module = await import("./SettingsPrivacySection");
  return { default: module.SettingsPrivacySection };
});

const settingsIcons = {
  general: Building2,
  team: UsersRound,
  security: LockKeyhole,
  privacy: ShieldCheck,
} as const;

export function SettingsView({
  section,
  onSectionChange,
  onReset,
  onOpenVision,
}: {
  section: SettingsSection;
  onSectionChange: (section: SettingsSection) => void;
  onReset: () => Promise<void>;
  onOpenVision: () => void;
}) {
  return (
    <div className="settings-workspace">
      <nav className="settings-navigation" aria-label="Secciones de configuración">
        {settingsNavigation.map((item) => {
          const Icon = settingsIcons[item.id];
          return (
            <button
              aria-current={item.id === section ? "page" : undefined}
              className={item.id === section ? "active" : undefined}
              key={item.id}
              onClick={() => onSectionChange(item.id)}
            >
              <Icon size={16} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
      <Suspense fallback={(
        <div className="settings-loading panel" role="status">
          <LoaderCircle size={20} />
          <span>Cargando configuración…</span>
        </div>
      )}>
        {section === "general" && (
          <SettingsGeneralSection onReset={onReset} onOpenVision={onOpenVision} />
        )}
        {section === "team" && <SettingsTeamSection />}
        {section === "security" && <SettingsSecuritySection />}
        {section === "privacy" && <SettingsPrivacySection />}
      </Suspense>
    </div>
  );
}
