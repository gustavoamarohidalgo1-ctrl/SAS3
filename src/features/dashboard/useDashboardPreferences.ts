import { useEffect, useState } from "react";
import {
  defaultDashboardPreferences,
  type DashboardPreferences,
} from "./dashboardPreferences";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";
import type { MemberRole } from "../../domain/models";

const baseStorageKey = "cobraclaro:dashboard-preferences";

export function useDashboardPreferences(role: MemberRole = "owner") {
  const storageKey = scopedStorageKey(baseStorageKey, usePersistenceScope());
  const [preferences, setPreferences] = useState<DashboardPreferences>(() => {
    try {
      const stored = JSON.parse(window.localStorage?.getItem(storageKey) ?? "null");
      const roleDefaults = role === "collector" || role === "sales" ? {
        ...defaultDashboardPreferences, mode: "operational" as const, compact: true,
        metricColumns: 3 as const,
        sectionOrder: ["priority", "focus", "invoices", "metrics", "briefing", "analysis", "weekly"] as const,
      } : defaultDashboardPreferences;
      const storedOrder = Array.isArray(stored?.sectionOrder)
        ? stored.sectionOrder : roleDefaults.sectionOrder;
      return {
        ...roleDefaults,
        ...stored,
        sectionOrder: [
          ...defaultDashboardPreferences.sectionOrder.filter((section) => !storedOrder.includes(section)),
          ...storedOrder,
        ],
      };
    } catch {
      return defaultDashboardPreferences;
    }
  });
  useEffect(() => {
    try { window.localStorage?.setItem(storageKey, JSON.stringify(preferences)); }
    catch { /* Las preferencias siguen activas durante la sesión. */ }
  }, [preferences, storageKey]);
  return [preferences, setPreferences] as const;
}
