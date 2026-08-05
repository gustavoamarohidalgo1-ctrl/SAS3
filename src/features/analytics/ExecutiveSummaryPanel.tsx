import { Copy, FileText, Layers3 } from "lucide-react";
import { useAnalyticsCapability } from "../../application/providers/CobraClaroCapabilities";
import { outstanding } from "../../domain/portfolio";
import { formatMoney } from "../../shared/lib/formatters";

export function ExecutiveSummaryPanel() {
  const { clients = [], invoices = [], payments = [], currency = "PEN",
    today = new Date().toISOString().slice(0, 10) } = useAnalyticsCapability();
  const open = invoices.filter((invoice) => !["paid", "cancelled"].includes(invoice.status));
  const overdue = open.filter((invoice) => invoice.dueAt < today);
  const overdueAmount = overdue.reduce((sum, invoice) => sum + outstanding(invoice), 0);
  const exposed = clients.filter((client) => {
    const balance = open.filter((invoice) => invoice.clientId === client.id)
      .reduce((sum, invoice) => sum + outstanding(invoice), 0);
    return client.creditLimit > 0 && balance / client.creditLimit >= .7;
  });
  const segments = [
    ["Saludables", clients.filter((client) => client.risk === "healthy").length, "Sin señales críticas"],
    ["Atención", clients.filter((client) => client.risk === "watch").length, "Requieren seguimiento"],
    ["Críticos", clients.filter((client) => client.risk === "critical").length, "Prioridad operativa"],
    ["Alta exposición", exposed.length, "Uso de crédito ≥ 70%"],
  ] as const;
  const summary = `${overdue.length} facturas concentran ${formatMoney(overdueAmount, currency)} vencidos. ` +
    `${exposed.length} clientes usan al menos 70% de su línea. ` +
    `Se registraron ${payments.length} pagos en el historial disponible.`;
  return <section className="panel executive-summary-panel">
    <div className="advanced-heading"><div><span className="eyebrow">RESUMEN EJECUTIVO</span>
      <h2>Lectura automática de la cartera</h2></div><FileText /></div>
    <p>{summary}</p><button className="secondary-button"
      onClick={() => void navigator.clipboard?.writeText(summary)}><Copy size={15} /> Copiar resumen</button>
    <div className="client-segments"><span><Layers3 size={16} /> Segmentación dinámica</span>
      {segments.map(([name, count, detail]) => <article key={name}>
        <strong>{count}</strong><span>{name}</span><small>{detail}</small></article>)}</div>
  </section>;
}
