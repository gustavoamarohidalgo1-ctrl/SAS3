import {
  Activity,
  CircleDollarSign,
  Clock3,
  CreditCard,
  TrendingUp,
} from "lucide-react";
import type { PortfolioSummary } from "../../../domain/contracts/WorkspaceGateway";
import type { Invoice, Payment } from "../../../domain/models";
import { outstanding } from "../../../domain/portfolio";
import { formatMoney } from "../../../shared/lib/formatters";
import { MetricCard } from "./MetricCard";
import { ProductSectionHeading } from "../../../shared/components/ProductUI";

export function DashboardMetrics({
  summary,
  invoices,
  payments,
  today,
  showComparisons = true,
  comparisonDays = 30,
}: {
  summary: PortfolioSummary;
  invoices: Invoice[];
  payments: Payment[];
  today: string;
  showComparisons?: boolean;
  comparisonDays?: 7 | 30 | 90;
}) {
  const anchor = new Date(`${today}T12:00:00Z`).valueOf();
  const windowValue = <T,>(items: T[], dateOf: (item: T) => string,
    valueOf: (item: T) => number, fromDays: number, toDays: number) => items.reduce((total, item) => {
    const age = (anchor - new Date(`${dateOf(item).slice(0, 10)}T12:00:00Z`).valueOf()) / 86_400_000;
    return age >= fromDays && age < toDays ? total + valueOf(item) : total;
  }, 0);
  const comparison = (current: number, previous: number, label: string, higherIsPositive = true) => ({
    value: previous ? `${current >= previous ? "+" : ""}${Math.round((current - previous) / previous * 100)}%` : "Nuevo",
    label,
    positive: current >= previous ? higherIsPositive : !higherIsPositive,
  });
  const issuedNow = windowValue(invoices, (item) => item.issuedAt, (item) => item.amount, 0, comparisonDays);
  const issuedBefore = windowValue(invoices, (item) => item.issuedAt, (item) => item.amount, comparisonDays, comparisonDays * 2);
  const dueNow = windowValue(invoices.filter((item) => !["paid", "cancelled"].includes(item.status)),
    (item) => item.dueAt, outstanding, 0, comparisonDays);
  const dueBefore = windowValue(invoices.filter((item) => !["paid", "cancelled"].includes(item.status)),
    (item) => item.dueAt, outstanding, comparisonDays, comparisonDays * 2);
  const paidNow = windowValue(payments, (item) => item.paidAt, (item) => item.amount, 0, comparisonDays);
  const paidBefore = windowValue(payments, (item) => item.paidAt, (item) => item.amount, comparisonDays, comparisonDays * 2);
  const weekly = (items: Invoice[]) => [5, 4, 3, 2, 1, 0].map((week) =>
    windowValue(items, (item) => item.issuedAt, (item) => item.amount, week * 7, (week + 1) * 7));
  return (
    <section className="dashboard-metrics-section">
      <ProductSectionHeading className="dashboard-section-heading" icon={Activity}
        eyebrow="INDICADORES CLAVE" title="Pulso de la cartera"
        description="Lectura consolidada del saldo, riesgo y recuperación." />
      <div className="metrics-grid">
        <MetricCard
          title="Cartera total"
          value={formatMoney(summary.portfolio, summary.currency)}
          helper="Saldo abierto actualizado"
          trend="up"
          icon={CircleDollarSign}
          tone="teal"
          comparison={showComparisons ? comparison(issuedNow, issuedBefore, `facturación vs. ${comparisonDays} días anteriores`) : undefined}
          series={showComparisons ? weekly(invoices) : undefined}
        />
        <MetricCard
          title="Monto vencido"
          value={formatMoney(summary.overdueAmount, summary.currency)}
          helper={`${summary.overdueInvoiceCount} facturas requieren acción`}
          trend="down"
          icon={Clock3}
          tone="coral"
          comparison={showComparisons ? comparison(dueNow, dueBefore, "vencimientos vs. tramo anterior", false) : undefined}
        />
        <MetricCard
          title="Promesas de pago"
          value={formatMoney(summary.activePromiseAmount, summary.currency)}
          helper={`${summary.activePromiseCount} compromisos activos`}
          icon={CreditCard}
          tone="amber"
          comparison={showComparisons ? { value: `${summary.activePromiseCount}`, label: "compromisos actualmente activos" } : undefined}
        />
        <MetricCard
          title="Días promedio de cobro"
          value={`${summary.averageCollectionDays || "—"} días`}
          helper={`${formatMoney(summary.recovered, summary.currency)} recuperado`}
          trend="up"
          icon={TrendingUp}
          tone="lime"
          comparison={showComparisons ? comparison(paidNow, paidBefore, `recuperación vs. ${comparisonDays} días anteriores`) : undefined}
          series={showComparisons ? [5, 4, 3, 2, 1, 0].map((week) =>
            windowValue(payments, (item) => item.paidAt, (item) => item.amount, week * 7, (week + 1) * 7)) : undefined}
        />
      </div>
    </section>
  );
}
