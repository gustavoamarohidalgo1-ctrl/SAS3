import { CircleDollarSign } from "lucide-react";
import { useAnalyticsCapability } from "../../application/providers/CobraClaroCapabilities";
import { formatMoney } from "../../shared/lib/formatters";
import { ActivationFunnelPanel } from "./ActivationFunnelPanel";
import { SmartInsightsPanel } from "./SmartInsightsPanel";
import { ExecutiveSummaryPanel } from "./ExecutiveSummaryPanel";
import { DecisionIntelligenceLab } from "./DecisionIntelligenceLab";
import { LocalDraftNotice } from "../../shared/components/LocalDraftNotice";

export function AnalyticsView() {
  const {
    portfolioSummary,
    clientRiskSummary,
    subscription,
    region,
    loadActivationFunnel,
    runtime,
  } = useAnalyticsCapability();
  const subscriptionCost =
    subscription.monthlyPriceMinor /
    10 ** subscription.currencyFractionDigits;
  const planCoverage = subscriptionCost > 0
    ? Math.round(
        (portfolioSummary.attributableRecovered ?? 0) / subscriptionCost,
      )
    : 0;
  const computedAt = new Intl.DateTimeFormat(region.locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(portfolioSummary.computedAt));
  const money = (amount: number) => formatMoney(amount, portfolioSummary.currency);

  return (
    <>
      <div className="roi-hero">
        <div>
          <span className="eyebrow light">COBERTURA DEL PLAN</span>
          <h2>Recuperación con gestión atribuible</h2>
          <strong>{money(portfolioSummary.attributableRecovered ?? 0)}</strong>
          <p>
            El monto con gestión previa equivale a {planCoverage}× el costo
            mensual del plan {subscription.planName}; no implica causalidad.
          </p>
        </div>
        <CircleDollarSign size={52} />
      </div>
      <div className="analytics-grid">
        {[
          [
            "Cartera gestionada",
            money(portfolioSummary.portfolio),
          ],
          [
            "Vencido actual",
            money(portfolioSummary.overdueAmount),
          ],
          ["Facturas abiertas", String(portfolioSummary.openInvoiceCount)],
          ["Promesas activas", String(portfolioSummary.activePromiseCount)],
          [
            "Días promedio de cobro",
            String(portfolioSummary.averageCollectionDays),
          ],
          [
            "Línea base de cobro",
            `${portfolioSummary.baselineCollectionDays ?? 0} días`,
          ],
          [
            "Eficiencia de cobranza",
            `${portfolioSummary.collectionEffectiveness ?? 0}%`,
          ],
          [
            "Promesas cumplidas",
            `${portfolioSummary.promiseKeptRate ?? 0}%`,
          ],
          ["Clientes saludables", String(clientRiskSummary.healthyClients)],
        ].map(([label, value]) => (
          <article className="analytics-card" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </div>
      <ActivationFunnelPanel
        loadFunnel={loadActivationFunnel}
        locale={region.locale}
      />
      {runtime === "supabase" && <LocalDraftNotice>Las recomendaciones siguientes
        son heurísticas locales; los indicadores anteriores sí son autoritativos.</LocalDraftNotice>}
      <SmartInsightsPanel />
      <ExecutiveSummaryPanel />
      <DecisionIntelligenceLab />
      <p className="analytics-computed-at">
        Indicadores autoritativos calculados el {computedAt}. La recuperación
        atribuible exige una tarea completada o un mensaje previo dentro de
        los 30 días anteriores al pago.
      </p>
    </>
  );
}
