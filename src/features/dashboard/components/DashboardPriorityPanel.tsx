import { ArrowRight, Clock3, TrendingDown } from "lucide-react";
import type { CSSProperties } from "react";
import type { PortfolioSummary } from "../../../domain/contracts/WorkspaceGateway";
import { formatMoney } from "../../../shared/lib/formatters";

export function DashboardPriorityPanel({
  summary,
  onOpenOperations,
}: {
  summary: PortfolioSummary;
  onOpenOperations: () => void;
}) {
  const overdueRatio = summary.portfolio > 0
    ? Math.min(100, Math.round((summary.overdueAmount / summary.portfolio) * 100))
    : 0;
  const hasOverdue = summary.overdueInvoiceCount > 0;
  const tone = overdueRatio >= 40
    ? "critical"
    : overdueRatio >= 20
      ? "watch"
      : "healthy";

  return (
    <section className={`dashboard-priority ${tone}`}>
      <div className="dashboard-priority-copy">
        <span className="eyebrow">PRIORIDAD DE HOY</span>
        <h2>
          {hasOverdue
            ? `${summary.overdueInvoiceCount} facturas vencidas necesitan atención`
            : "Tu cartera está al día"}
        </h2>
        <p>
          {hasOverdue
            ? "Empieza por los saldos con mayor atraso y registra cada compromiso desde el centro operativo."
            : "No tienes facturas vencidas. Revisa los próximos vencimientos para mantener el ritmo."}
        </p>
        <button className="priority-action" onClick={onOpenOperations}>
          {hasOverdue ? "Revisar prioridades" : "Ver operación"}
          <ArrowRight size={17} />
        </button>
      </div>

      <div className="dashboard-priority-insight">
        <div
          className="priority-gauge"
          role="progressbar"
          aria-label="Porcentaje vencido de la cartera"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={overdueRatio}
          style={{ "--priority-value": `${overdueRatio * 3.6}deg` } as CSSProperties}
        >
          <div>
            <strong>{overdueRatio}%</strong>
            <span>vencido</span>
          </div>
        </div>
        <div className="priority-facts">
          <div>
            <Clock3 size={16} />
            <span>Monto vencido</span>
            <strong>
              {formatMoney(summary.overdueAmount, summary.currency)}
            </strong>
          </div>
          <div>
            <TrendingDown size={16} />
            <span>Recuperado</span>
            <strong>{formatMoney(summary.recovered, summary.currency)}</strong>
          </div>
        </div>
      </div>
    </section>
  );
}
