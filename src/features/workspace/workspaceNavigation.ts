import {
  navigation,
  navigationForCapabilities,
  navigationForPath,
  navigationForView,
} from "../../app/navigation";
import type { ViewName } from "../../app/view";
import {
  settingsPathForSection,
  settingsSectionForPath,
  type SettingsSection,
} from "../settings/settingsNavigation";

export type WorkspaceRouteStatus = "matched" | "disabled" | "not-found";

export function resolveWorkspaceNavigation(
  enabledCapabilities: readonly string[],
  pathname: string,
  navigate: (path: string) => void,
) {
  const items = navigationForCapabilities(enabledCapabilities);
  const settingsSection = settingsSectionForPath(pathname);
  const settingsItem = settingsSection
    ? items.find((item) => item.id === "settings")
    : undefined;
  const clientDetailItem = /^\/clientes\/[^/]+$/u.test(pathname)
    ? items.find((item) => item.id === "clients") : undefined;
  const exactItem = items.find((item) => item.path === pathname) ??
    settingsItem ?? clientDetailItem;
  const routeStatus: WorkspaceRouteStatus = exactItem
    ? "matched"
    : navigation.some((item) => item.path === pathname)
      ? "disabled"
      : "not-found";
  const view = (exactItem ?? navigationForPath(pathname, items)).id;
  return {
    items,
    view,
    routeStatus,
    pageMetadata: navigationForView(view, items),
    settingsSection: settingsSection ?? "general",
    setView: (nextView: ViewName) =>
      navigate(navigationForView(nextView, items).path),
    setSettingsSection: (section: SettingsSection) =>
      navigate(settingsPathForSection(section)),
  };
}
