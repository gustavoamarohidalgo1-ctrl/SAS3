import { useMemo, useState } from "react";
import { addAmounts } from "../../../domain/money";
import {
  daysFromDue,
  outstanding,
} from "../../../domain/portfolio";
import {
  formatCompactMoney,
} from "../../../shared/lib/formatters";
import type { CurrencyCode, Invoice } from "../../../domain/models";

export function PortfolioChart({
  invoices,
  currency,
  today,
}: {
  invoices: Invoice[];
  currency: CurrencyCode;
  today: string;
}) {
  const [metric, setMetric] = useState<"amount" | "count">("amount");
  const buckets = useMemo(() => {
    const open = invoices.filter((invoice) =>
      ["pending", "promised"].includes(invoice.status),
    );
    const amounts = [0, 0, 0, 0];
    const counts = [0, 0, 0, 0];
    open.forEach((invoice) => {
      const delay = daysFromDue(invoice.dueAt, today);
      const bucket = delay <= 0 ? 0 : delay <= 15 ? 1 : delay <= 30 ? 2 : 3;
      amounts[bucket] += outstanding(invoice);
      counts[bucket] += 1;
    });
    return { amounts, counts };
  }, [invoices, today]);
  const values = metric === "amount" ? buckets.amounts : buckets.counts;
  const max = Math.max(...values, 1);
  const data = [
    { label: "Por vencer", value: values[0], tone: "teal" },
    { label: "1–15 días", value: values[1], tone: "lime" },
    { label: "16–30 días", value: values[2], tone: "amber" },
    { label: "+30 días", value: values[3], tone: "coral" },
  ];

  return (
    <section className="panel portfolio-chart">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">SALUD DE CARTERA</span>
          <h2>Antigüedad de saldos</h2>
        </div>
        <div className="chart-metric-switch" aria-label="Métrica del gráfico">
          <button className={metric === "amount" ? "active" : ""}
            aria-pressed={metric === "amount"} onClick={() => setMetric("amount")}>
            Monto
          </button>
          <button className={metric === "count" ? "active" : ""}
            aria-pressed={metric === "count"} onClick={() => setMetric("count")}>
            Facturas
          </button>
        </div>
      </div>
      <div className="bar-chart">
        {data.map((item) => (
          <div className="bar-column" key={item.label}>
            <span className="bar-value">
              {metric === "amount"
                ? formatCompactMoney(item.value, currency)
                : `${item.value} ${item.value === 1 ? "factura" : "facturas"}`}
            </span>
            <svg
              role="img"
              aria-label={`${item.label}: ${metric === "amount" ? formatCompactMoney(item.value, currency) : item.value}`}
              className="bar-track"
              preserveAspectRatio="none"
              viewBox="0 0 20 100"
            >
              <rect
                className={`bar-fill ${item.tone}`}
                height={Math.max(10, (item.value / max) * 100)}
                rx="3"
                width="20"
                x="0"
                y={100 - Math.max(10, (item.value / max) * 100)}
              />
            </svg>
            <span className="bar-label">{item.label}</span>
          </div>
        ))}
      </div>
      <div className="chart-summary">
        <div>
          <span className="summary-dot healthy" />
          <span>Cartera sana</span>
          <strong>
            {Math.round(
              (buckets.amounts[0] /
                Math.max(
                  1,
                  buckets.amounts.reduce((total, value) => total + value),
                )) *
                100,
            )}
            %
          </strong>
        </div>
        <div>
          <span className="summary-dot risk" />
          <span>En riesgo</span>
          <strong>
            {formatCompactMoney(
              addAmounts([buckets.amounts[2], buckets.amounts[3]], currency),
              currency,
            )}
          </strong>
        </div>
      </div>
    </section>
  );
}
