import {
  CircleDollarSign,
  Clock3,
  CreditCard,
  TrendingUp,
} from "lucide-react";
import type { PortfolioSummary } from "../../../domain/contracts/WorkspaceGateway";
import { formatMoney } from "../../../shared/lib/formatters";
import { MetricCard } from "./MetricCard";

export function DashboardMetrics({
  summary,
}: {
  summary: PortfolioSummary;
}) {
  return (
    <div className="metrics-grid">
      <MetricCard
        title="Cartera total"
        value={formatMoney(summary.portfolio, summary.currency)}
        helper="Saldo abierto actualizado"
        trend="up"
        icon={CircleDollarSign}
        tone="teal"
      />
      <MetricCard
        title="Monto vencido"
        value={formatMoney(summary.overdueAmount, summary.currency)}
        helper={`${summary.overdueInvoiceCount} facturas requieren acción`}
        trend="down"
        icon={Clock3}
        tone="coral"
      />
      <MetricCard
        title="Promesas de pago"
        value={formatMoney(summary.activePromiseAmount, summary.currency)}
        helper={`${summary.activePromiseCount} compromisos activos`}
        icon={CreditCard}
        tone="amber"
      />
      <MetricCard
        title="Días promedio de cobro"
        value={`${summary.averageCollectionDays || "—"} días`}
        helper={`${formatMoney(summary.recovered, summary.currency)} recuperado`}
        trend="up"
        icon={TrendingUp}
        tone="lime"
      />
    </div>
  );
}
