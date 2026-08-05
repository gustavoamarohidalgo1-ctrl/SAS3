export type DashboardSection =
  | "metrics"
  | "briefing"
  | "priority"
  | "weekly"
  | "analysis"
  | "focus"
  | "invoices";

export type DashboardViewMode = "executive" | "operational";

export interface DashboardPreferences {
  weekly: boolean;
  briefing: boolean;
  analysis: boolean;
  focus: boolean;
  invoices: boolean;
  priorityFirst: boolean;
  compact: boolean;
  metricColumns: 3 | 4;
  mode: DashboardViewMode;
  showComparisons: boolean;
  comparisonDays: 7 | 30 | 90;
  monthlyGoal: number;
  sectionOrder: DashboardSection[];
}

export const defaultDashboardPreferences: DashboardPreferences = {
  weekly: true,
  briefing: true,
  analysis: true,
  focus: true,
  invoices: true,
  priorityFirst: false,
  compact: false,
  metricColumns: 4,
  mode: "executive",
  showComparisons: true,
  comparisonDays: 30,
  monthlyGoal: 100_000,
  sectionOrder: ["briefing", "metrics", "priority", "weekly", "analysis", "focus", "invoices"],
};
