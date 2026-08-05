import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Maximize2, Minimize2, Printer } from "lucide-react";
import type {
  CreditEvaluationDecision,
  PortfolioSummary,
  PortfolioWindow,
  WeeklyValueReport as WeeklyValueReportValue,
} from "../../domain/contracts/WorkspaceGateway";
import type {
  Client,
  CreditEvaluation,
  CurrencyCode,
  Invoice,
  PaymentPromise,
  CollectionTask,
  InvoiceDispute,
  Payment,
  MemberRole,
} from "../../domain/models";
import { InvoiceTable, type InvoiceFilter } from "../invoicing/InvoiceTable";
import { CollectionFocus } from "./components/CollectionFocus";
import { CreditCheck } from "./components/CreditCheck";
import { OnboardingProgress } from "./components/OnboardingProgress";
import { PortfolioChart } from "./components/PortfolioChart";
import { WeeklyValueReport } from "./components/WeeklyValueReport";
import { DashboardMetrics } from "./components/DashboardMetrics";
import { DashboardPriorityPanel } from "./components/DashboardPriorityPanel";
import { DashboardCustomizer } from "./components/DashboardCustomizer";
import { useDashboardPreferences } from "./useDashboardPreferences";
import { DailyBriefing } from "./components/DailyBriefing";
import { DashboardGoalPanel } from "./components/DashboardGoalPanel";

export function DashboardView({
  clients,
  invoices,
  currency,
  today,
  locale,
  taxIdLabel,
  search,
  status,
  onSearch,
  onStatus,
  onPayment,
  onPromise,
  onOpenOperations,
  onEvaluation,
  portfolioSummary,
  portfolioWindow,
  promises,
  collectionTasks,
  invoiceDisputes,
  weeklyValueReport,
  payments = [],
  userRole = "owner",
}: {
  clients: Client[];
  invoices: Invoice[];
  promises: PaymentPromise[];
  payments?: Payment[];
  userRole?: MemberRole;
  currency: CurrencyCode;
  today: string;
  locale: string;
  taxIdLabel: string;
  search: string;
  status: InvoiceFilter;
  onSearch: (value: string) => void;
  onStatus: (value: InvoiceFilter) => void;
  onPayment: (invoiceId: string) => void;
  onPromise: (invoiceId: string) => void;
  onOpenOperations: () => void;
  onEvaluation: (
    evaluation: Omit<CreditEvaluation, "id" | "createdAt">,
  ) => Promise<CreditEvaluationDecision>;
  portfolioSummary: PortfolioSummary;
  portfolioWindow: PortfolioWindow;
  collectionTasks: CollectionTask[];
  invoiceDisputes: InvoiceDispute[];
  weeklyValueReport: WeeklyValueReportValue;
}) {
  const [preferences, setPreferences] = useDashboardPreferences(userRole);
  const priority = (
    <DashboardPriorityPanel
      summary={portfolioSummary}
      onOpenOperations={onOpenOperations}
    />
  );
  const sections: Record<string, ReactNode> = {
    briefing: preferences.briefing ? <DailyBriefing clients={clients} invoices={invoices}
      payments={payments} promises={promises} currency={currency} today={today}
      onOpenOperations={onOpenOperations} /> : null,
    metrics: <DashboardMetrics summary={portfolioSummary} invoices={invoices}
      payments={payments} today={today} showComparisons={preferences.showComparisons}
      comparisonDays={preferences.comparisonDays} />,
    priority,
    weekly: preferences.weekly ? <WeeklyValueReport
      report={weeklyValueReport} currency={currency} locale={locale} /> : null,
    analysis: preferences.analysis ? <div className="dashboard-grid">
      <PortfolioChart invoices={invoices} currency={currency} today={today} />
      <CreditCheck clients={clients} invoices={invoices} today={today}
        onEvaluation={onEvaluation} />
    </div> : null,
    focus: preferences.focus ? <CollectionFocus
      clients={clients} invoices={invoices} currency={currency} today={today}
      markPaid={onPayment} addPromise={onPromise}
      openOperations={onOpenOperations} promises={promises}
      collectionTasks={collectionTasks} invoiceDisputes={invoiceDisputes} /> : null,
    invoices: preferences.invoices ? <InvoiceTable
      clients={clients} invoices={invoices} search={search} status={status}
      onSearch={onSearch} onStatus={onStatus} markPaid={onPayment}
      addPromise={onPromise} limit={5} today={today} locale={locale}
      taxIdLabel={taxIdLabel} portfolioWindow={portfolioWindow}
      payments={payments} promises={promises} /> : null,
  };
  const [presentation, setPresentation] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.presentation = presentation ? "active" : "inactive";
    return () => { document.documentElement.dataset.presentation = "inactive"; };
  }, [presentation]);
  return (
    <div className={`dashboard-view dashboard-${preferences.mode} ${preferences.compact ? "compact" : ""}`}
      style={{ "--dashboard-metric-columns": preferences.metricColumns } as CSSProperties}>
      <div className="dashboard-control-bar">
        <div>
          <span>VISTA EJECUTIVA</span>
          <strong>Tu operación financiera, en un solo lugar</strong>
        </div>
        <div className="dashboard-control-actions">
          <button className="dashboard-presentation-toggle" onClick={() => setPresentation((value) => !value)}
            aria-pressed={presentation}>
            {presentation ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            {presentation ? "Salir de presentación" : "Presentar"}
          </button>
          <button className="dashboard-presentation-toggle" onClick={() => window.print()}>
            <Printer size={15} /> Exportar PDF
          </button>
          <DashboardCustomizer value={preferences} onChange={setPreferences} />
        </div>
      </div>
      <OnboardingProgress />
      <DashboardGoalPanel payments={payments} today={today} currency={currency}
        goal={preferences.monthlyGoal} />
      {preferences.sectionOrder.map((section) => (
        sections[section] ? <div className={`dashboard-module dashboard-module-${section}`}
          key={section} aria-label={`Módulo ${section}`}>
          {sections[section]}</div> : null
      ))}
    </div>
  );
}
