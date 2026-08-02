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
} from "../../domain/models";
import { InvoiceTable, type InvoiceFilter } from "../invoicing/InvoiceTable";
import { CollectionFocus } from "./components/CollectionFocus";
import { CreditCheck } from "./components/CreditCheck";
import { OnboardingProgress } from "./components/OnboardingProgress";
import { PortfolioChart } from "./components/PortfolioChart";
import { WeeklyValueReport } from "./components/WeeklyValueReport";
import { DashboardMetrics } from "./components/DashboardMetrics";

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
}: {
  clients: Client[];
  invoices: Invoice[];
  promises: PaymentPromise[];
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
  return (
    <>
      <OnboardingProgress />
      <DashboardMetrics summary={portfolioSummary} />

      <WeeklyValueReport
        report={weeklyValueReport}
        currency={currency}
        locale={locale}
      />

      <div className="dashboard-grid">
        <PortfolioChart
          invoices={invoices}
          currency={currency}
          today={today}
        />
        <CreditCheck
          clients={clients}
          invoices={invoices}
          today={today}
          onEvaluation={onEvaluation}
        />
      </div>

      <CollectionFocus
        clients={clients}
        invoices={invoices}
        currency={currency}
        today={today}
        markPaid={onPayment}
        addPromise={onPromise}
        openOperations={onOpenOperations}
        promises={promises}
        collectionTasks={collectionTasks}
        invoiceDisputes={invoiceDisputes}
      />

      <InvoiceTable
        clients={clients}
        invoices={invoices}
        search={search}
        status={status}
        onSearch={onSearch}
        onStatus={onStatus}
        markPaid={onPayment}
        addPromise={onPromise}
        limit={5}
        today={today}
        locale={locale}
        taxIdLabel={taxIdLabel}
        portfolioWindow={portfolioWindow}
      />
    </>
  );
}
