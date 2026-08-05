import { Target } from "lucide-react";
import type { CurrencyCode, Payment } from "../../../domain/models";
import { formatMoney } from "../../../shared/lib/formatters";

export function DashboardGoalPanel({ payments, today, currency, goal }: {
  payments: Payment[]; today: string; currency: CurrencyCode; goal: number;
}) {
  const month = today.slice(0, 7);
  const recovered = payments.filter((payment) => payment.paidAt.startsWith(month))
    .reduce((total, payment) => total + payment.amount, 0);
  const progress = goal > 0 ? Math.min(100, Math.round(recovered / goal * 100)) : 0;
  const gap = Math.max(0, goal - recovered);
  return <section className="panel team-goals-panel" aria-labelledby="monthly-goal-title">
    <div className="advanced-heading"><div><span className="eyebrow">META MENSUAL</span>
      <h2 id="monthly-goal-title">Progreso de recuperación</h2></div><Target /></div>
    <article><div><strong>{progress}% alcanzado</strong>
      <small>{gap > 0 ? `Faltan ${formatMoney(gap, currency)} para completar la meta.`
        : "Meta alcanzada; protege el resultado y revisa la calidad de los acuerdos."}</small></div>
      <div><strong>{formatMoney(recovered, currency)}</strong>
        <small>de {formatMoney(goal, currency)}</small></div></article>
    <div className="comparison-track" role="progressbar" aria-label={`Progreso mensual ${progress}%`}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
      <span style={{ width: `${progress}%` }} />
    </div>
  </section>;
}
