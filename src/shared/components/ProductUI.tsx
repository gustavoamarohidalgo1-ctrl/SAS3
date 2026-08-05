import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function ProductSectionHeading({
  eyebrow,
  title,
  description,
  icon: Icon,
  actions,
  className = "",
}: {
  eyebrow: string;
  title: string;
  description?: string;
  icon?: LucideIcon;
  actions?: ReactNode;
  className?: string;
}) {
  return <header className={`product-section-heading ${className}`.trim()}>
    {Icon && <span className="product-section-icon" aria-hidden="true"><Icon size={18} /></span>}
    <div><span>{eyebrow}</span><h2>{title}</h2></div>
    {description && <p>{description}</p>}
    {actions && <div className="product-section-actions">{actions}</div>}
  </header>;
}

export function ProductState({
  icon: Icon,
  title,
  detail,
  action,
  tone = "neutral",
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  action?: ReactNode;
  tone?: "neutral" | "warning" | "danger" | "success";
}) {
  return <div className={`product-state ${tone}`} role={tone === "danger" ? "alert" : "status"}>
    <span><Icon size={22} /></span><strong>{title}</strong><p>{detail}</p>{action}
  </div>;
}

export function ProductSegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string; icon?: LucideIcon }>;
  onChange: (value: T) => void;
}) {
  return <div className="product-segmented" role="group" aria-label={label}>
    {options.map((option) => {
      const Icon = option.icon;
      return <button key={option.value} className={value === option.value ? "active" : ""}
        aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
        {Icon && <Icon size={14} />}{option.label}
      </button>;
    })}
  </div>;
}

export function ProductStatus({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "info" | "success" | "warning" | "danger";
}) {
  return <span className={`product-status ${tone}`}>{children}</span>;
}
