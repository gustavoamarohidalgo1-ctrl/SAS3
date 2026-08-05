import {
  ArrowDownRight,
  ArrowUpRight,
  type LucideIcon,
} from "lucide-react";

export function MetricCard({
  title,
  value,
  helper,
  trend,
  icon: Icon,
  tone,
  comparison,
  series,
}: {
  title: string;
  value: string;
  helper: string;
  trend?: "up" | "down";
  icon: LucideIcon;
  tone: string;
  comparison?: { value: string; label: string; positive?: boolean };
  series?: number[];
}) {
  const max = Math.max(...(series ?? [1]), 1);
  const points = series?.map((item, index) =>
    `${(index / Math.max(1, series.length - 1)) * 100},${30 - (item / max) * 26}`).join(" ");
  return (
    <article className="metric-card">
      <div className={`metric-icon ${tone}`}>
        <Icon size={20} />
      </div>
      <div className="metric-title">{title}</div>
      <strong className="metric-value">{value}</strong>
      <div className={`metric-helper ${trend ?? ""}`}>
        {trend === "up" && <ArrowUpRight size={15} />}
        {trend === "down" && <ArrowDownRight size={15} />}
        {helper}
      </div>
      {comparison && <div className={`metric-comparison ${comparison.positive === false ? "negative" : ""}`}>
        <strong>{comparison.value}</strong><span>{comparison.label}</span>
      </div>}
      {points && <svg className="metric-sparkline" viewBox="0 0 100 32" preserveAspectRatio="none"
        role="img" aria-label={`Tendencia de ${title}`}>
        <polyline points={points} vectorEffect="non-scaling-stroke" />
      </svg>}
    </article>
  );
}
