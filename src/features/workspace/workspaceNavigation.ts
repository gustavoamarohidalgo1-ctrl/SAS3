import {
  navigationForCapabilities,
  navigationForPath,
  navigationForView,
} from "../../app/navigation";
import type { ViewName } from "../../app/view";

export function resolveWorkspaceNavigation(
  enabledCapabilities: readonly string[],
  pathname: string,
  navigate: (path: string) => void,
) {
  const items = navigationForCapabilities(enabledCapabilities);
  const view = navigationForPath(pathname, items).id;
  return {
    items,
    view,
    pageMetadata: navigationForView(view, items),
    setView: (nextView: ViewName) =>
      navigate(navigationForView(nextView, items).path),
  };
}
