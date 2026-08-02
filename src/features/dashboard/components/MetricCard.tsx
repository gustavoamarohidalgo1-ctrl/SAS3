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
}: {
  title: string;
  value: string;
  helper: string;
  trend?: "up" | "down";
  icon: LucideIcon;
  tone: string;
}) {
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
    </article>
  );
}
