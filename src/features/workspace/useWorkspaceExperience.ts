import { useEffect, useState } from "react";
import { useWorkspaceBrand } from "../../shared/hooks/useWorkspaceBrand";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";
import type { ViewName } from "../../app/view";

export interface WorkspaceExperiencePreferences {
  overdueAlerts?: boolean;
  promiseAlerts?: boolean;
  fontScale?: number;
  highContrast?: boolean;
  reduceMotion?: boolean;
  reduceTransparency?: boolean;
  density?: "compact" | "comfortable" | "spacious";
  mobileViews?: ViewName[];
  favoriteViews?: ViewName[];
}

function loadPreferences(storageKey: string): WorkspaceExperiencePreferences {
  try {
    return JSON.parse(window.localStorage?.getItem(
      storageKey,
    ) ?? "{}");
  } catch {
    return {};
  }
}

export function useWorkspaceExperience() {
  const brand = useWorkspaceBrand();
  const storageKey = scopedStorageKey(
    "cobraclaro:experience-preferences",
    usePersistenceScope(),
  );
  const [alertPreferences, setAlertPreferences] = useState(
    () => loadPreferences(storageKey),
  );
  useEffect(() => {
    const update = (event: Event) => setAlertPreferences(
      (event as CustomEvent<WorkspaceExperiencePreferences>).detail ?? {},
    );
    window.addEventListener("cobraclaro:preferences", update);
    return () => window.removeEventListener("cobraclaro:preferences", update);
  }, []);
  useEffect(() => {
    document.documentElement.style.fontSize = `${alertPreferences.fontScale ?? 100}%`;
    document.documentElement.dataset.contrast = alertPreferences.highContrast ? "high" : "standard";
    document.documentElement.dataset.motion = alertPreferences.reduceMotion ? "reduced" : "full";
    document.documentElement.dataset.transparency = alertPreferences.reduceTransparency ? "reduced" : "full";
    document.documentElement.dataset.density = alertPreferences.density ?? "comfortable";
  }, [alertPreferences]);
  return { alertPreferences, brand };
}
