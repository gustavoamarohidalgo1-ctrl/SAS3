import { useMemo } from "react";
import { ChevronDown } from "lucide-react";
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
  const buckets = useMemo(() => {
    const open = invoices.filter((invoice) =>
      ["pending", "promised"].includes(invoice.status),
    );
    const totals = [0, 0, 0, 0];
    open.forEach((invoice) => {
      const delay = daysFromDue(invoice.dueAt, today);
      if (delay <= 0) totals[0] += outstanding(invoice);
      else if (delay <= 15) totals[1] += outstanding(invoice);
      else if (delay <= 30) totals[2] += outstanding(invoice);
      else totals[3] += outstanding(invoice);
    });
    return totals;
  }, [invoices, today]);
  const max = Math.max(...buckets, 1);
  const data = [
    { label: "Por vencer", value: buckets[0], tone: "teal" },
    { label: "1–15 días", value: buckets[1], tone: "lime" },
    { label: "16–30 días", value: buckets[2], tone: "amber" },
    { label: "+30 días", value: buckets[3], tone: "coral" },
  ];

  return (
    <section className="panel portfolio-chart">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">SALUD DE CARTERA</span>
          <h2>Antigüedad de saldos</h2>
        </div>
        <button className="ghost-button">
          Últimos 30 días <ChevronDown size={15} />
        </button>
      </div>
      <div className="bar-chart">
        {data.map((item) => (
          <div className="bar-column" key={item.label}>
            <span className="bar-value">
              {formatCompactMoney(item.value, currency)}
            </span>
            <svg
              aria-hidden="true"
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
              (buckets[0] /
                Math.max(
                  1,
                  buckets.reduce((total, value) => total + value),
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
              addAmounts([buckets[2], buckets[3]], currency),
              currency,
            )}
          </strong>
        </div>
      </div>
    </section>
  );
}
