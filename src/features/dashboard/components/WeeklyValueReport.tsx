import { CheckCheck, CircleDollarSign, ListChecks, Target } from "lucide-react";
import type { WeeklyValueReport as WeeklyValueReportValue } from "../../../domain/contracts/WorkspaceGateway";
import type { CurrencyCode } from "../../../domain/models";
import { formatDate, formatMoney } from "../../../shared/lib/formatters";

export function WeeklyValueReport({
  report,
  currency,
  locale,
}: {
  report: WeeklyValueReportValue;
  currency: CurrencyCode;
  locale: string;
}) {
  return (
    <section className="panel weekly-value-report">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">RESULTADO DE LOS ÚLTIMOS 7 DÍAS</span>
          <h2>Valor generado por la operación</h2>
        </div>
        <span className="weekly-value-window">
          {formatDate(report.windowStart, locale)} –{" "}
          {formatDate(report.windowEnd, locale)}
        </span>
      </div>
      <div className="weekly-value-grid">
        <div>
          <CircleDollarSign size={18} />
          <span>Pagos registrados</span>
          <strong>{formatMoney(report.recoveredAmount, currency)}</strong>
        </div>
        <div>
          <CheckCheck size={18} />
          <span>Facturas con pago</span>
          <strong>{report.paidInvoiceCount}</strong>
        </div>
        <div>
          <Target size={18} />
          <span>Promesas cumplidas</span>
          <strong>
            {report.promiseReliability === undefined
              ? "Sin muestra"
              : `${report.promiseReliability}%`}
          </strong>
          <small>
            {report.keptPromises} cumplidas · {report.brokenPromises} incumplidas
          </small>
        </div>
        <div>
          <ListChecks size={18} />
          <span>Tareas completadas</span>
          <strong>{report.completedTasks}</strong>
        </div>
      </div>
      <p>
        Cifras descriptivas basadas en pagos, promesas y tareas registradas;
        no atribuyen causalidad a un mensaje específico.
      </p>
    </section>
  );
}
