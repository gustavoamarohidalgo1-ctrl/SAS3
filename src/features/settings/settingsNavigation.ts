export type SettingsSection =
  | "general"
  | "team"
  | "security"
  | "privacy";

export interface SettingsNavigationItem {
  id: SettingsSection;
  label: string;
  path: string;
}

export const settingsNavigation: readonly SettingsNavigationItem[] = [
  { id: "general", label: "General", path: "/configuracion/general" },
  { id: "team", label: "Equipo", path: "/configuracion/equipo" },
  { id: "security", label: "Seguridad y API", path: "/configuracion/seguridad" },
  { id: "privacy", label: "Privacidad", path: "/configuracion/privacidad" },
];

export function settingsSectionForPath(
  pathname: string,
): SettingsSection | undefined {
  if (pathname === "/configuracion") return "general";
  return settingsNavigation.find((item) => item.path === pathname)?.id;
}

export function settingsPathForSection(section: SettingsSection): string {
  return settingsNavigation.find((item) => item.id === section)?.path ??
    "/configuracion/general";
}
