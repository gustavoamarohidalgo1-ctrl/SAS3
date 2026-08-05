import { useState } from "react";
import { GitCompareArrows, Layers3 } from "lucide-react";
import type { ClientPortfolioItem } from "../../domain/contracts/WorkspaceGateway";
import { formatMoney } from "../../shared/lib/formatters";

export function ClientComparisonPanel({ items }: { items: ClientPortfolioItem[] }) {
  const [comparisonIds, setComparisonIds] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  return <>
    <details className="panel saved-views-control" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary><GitCompareArrows size={16} /> Comparar y segmentar clientes</summary>
      {open && <div><strong>Selecciona hasta tres clientes</strong>
        {items.slice(0, 12).map((item) => {
          const selected = comparisonIds.includes(item.client.id);
          return <label className="preference-toggle" key={item.client.id}>
            <span><strong>{item.client.name}</strong>
              <small>{item.risk} · {item.openInvoiceCount} abiertas</small></span>
            <input type="checkbox" checked={selected} disabled={!selected && comparisonIds.length >= 3}
              onChange={() => setComparisonIds(selected
                ? comparisonIds.filter((id) => id !== item.client.id)
                : [...comparisonIds, item.client.id])} />
          </label>;
        })}
      </div>}
    </details>
    {comparisonIds.length > 0 && <section className="panel team-goals-panel">
      <div className="advanced-heading"><div><span className="eyebrow">COMPARADOR 360°</span>
        <h2>Riesgo, exposición y probabilidad de pago</h2></div><Layers3 /></div>
      {items.filter((item) => comparisonIds.includes(item.client.id)).map((item) => {
        const probability = item.risk === "healthy" ? 88 : item.risk === "watch" ? 64 : 38;
        return <article key={item.client.id}><div><strong>{item.client.name}</strong>
          <small>{item.overdueInvoiceCount} vencidas · atraso máximo {item.worstDelayDays} días</small></div>
          <div><strong>{probability}% pago estimado</strong>
            <small>{formatMoney(item.outstandingAmount, item.client.creditCurrency)}</small></div></article>;
      })}
    </section>}
  </>;
}
