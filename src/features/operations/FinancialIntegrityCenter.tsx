import { useMemo, useState } from "react";
import { AlertOctagon, BookOpenCheck, CheckCircle2, Download, LockKeyhole } from "lucide-react";
import { useCobraClaroPortfolio, useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import { usePersistentObject } from "../../shared/hooks/usePersistentObject";
import { formatMoney } from "../../shared/lib/formatters";

type ApplicationMode = "fifo" | "proportional" | "manual";

export function FinancialIntegrityCenter() {
  const { clients, invoices, payments } = useCobraClaroPortfolio();
  const { currency, today } = useCobraClaroSession();
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [policy, setPolicy] = usePersistentObject("cobraclaro:payment-application-policy", {
    mode: "fifo" as ApplicationMode, allowOverpayment: false, requireReference: true,
  });
  const [closed, setClosed] = useState(false);
  const client = clients.find((item) => item.id === clientId);
  const clientInvoices = invoices.filter((item) => item.clientId === clientId);
  const ledger = useMemo(() => {
    const rows = [
      ...clientInvoices.map((invoice) => ({ id: `invoice:${invoice.id}`, date: invoice.issuedAt,
        kind: "Cargo", reference: invoice.number, debit: invoice.amount, credit: 0 })),
      ...payments.filter((payment) => clientInvoices.some((invoice) => invoice.id === payment.invoiceId))
        .map((payment) => ({ id: `payment:${payment.id}`, date: payment.paidAt,
          kind: "Pago", reference: payment.reference ?? payment.id, debit: 0, credit: payment.amount })),
    ].sort((left, right) => left.date.localeCompare(right.date));
    return rows.reduce<Array<(typeof rows)[number] & { balance: number }>>((result, row) => [
      ...result,
      { ...row, balance: (result.at(-1)?.balance ?? 0) + row.debit - row.credit },
    ], []);
  }, [clientInvoices, payments]);
  const duplicates = clients.filter((item, index) => clients.findIndex((candidate) => candidate.ruc === item.ruc) !== index);
  const issues = [
    ...duplicates.map((item) => `Identificación fiscal duplicada: ${item.ruc}`),
    ...clients.filter((item) => !item.email && !item.phone).map((item) => `${item.name} no tiene canal de contacto`),
    ...payments.filter((payment) => !payment.reference).map((payment) => `Pago ${payment.id} sin referencia`),
    ...invoices.filter((invoice) => invoice.amount <= 0).map((invoice) => `${invoice.number} tiene importe inválido`),
  ];
  const exportLedger = () => {
    const csv = ["fecha,tipo,referencia,cargo,abono,saldo", ...ledger.map((row) =>
      [row.date, row.kind, row.reference, row.debit, row.credit, row.balance].join(","))].join("\n");
    const anchor = document.createElement("a"); anchor.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    anchor.download = `estado-cuenta-${client?.ruc ?? "cliente"}.csv`; anchor.click(); URL.revokeObjectURL(anchor.href);
  };
  return <section className="advanced-suite financial-integrity-center">
    <header className="suite-heading"><div><span className="eyebrow">INTEGRIDAD FINANCIERA</span>
      <h2>Libro mayor, calidad y cierre diario</h2><p>Cada saldo puede reconstruirse desde cargos y abonos verificables.</p></div><BookOpenCheck /></header>
    <div className="integrity-grid">
      <article className="panel client-ledger"><header><div><span className="eyebrow">ESTADO DE CUENTA</span><h3>{client?.name ?? "Cliente"}</h3></div>
        <select aria-label="Cliente del libro mayor" value={clientId} onChange={(event) => setClientId(event.target.value)}>
          {clients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></header>
        <div className="ledger-table"><div className="ledger-head"><span>Fecha</span><span>Movimiento</span><span>Cargo</span><span>Abono</span><span>Saldo</span></div>
          {ledger.map((row) => <div key={row.id}><time>{row.date.slice(0, 10)}</time><span><b>{row.kind}</b><small>{row.reference}</small></span>
            <span>{row.debit ? formatMoney(row.debit, currency) : "—"}</span><span>{row.credit ? formatMoney(row.credit, currency) : "—"}</span>
            <strong>{formatMoney(row.balance, currency)}</strong></div>)}</div>
        <footer><span>Saldo reconstruido <strong>{formatMoney(ledger.at(-1)?.balance ?? 0, currency)}</strong></span>
          <button onClick={exportLedger}><Download /> Exportar estado</button></footer>
      </article>
      <aside className="integrity-side">
        <article className="panel data-quality-card"><h3><AlertOctagon /> Calidad de datos</h3><strong>{issues.length}</strong><span>observaciones detectadas</span>
          {issues.slice(0, 5).map((issue) => <small key={issue}>• {issue}</small>)}
          {!issues.length && <small><CheckCircle2 /> Sin inconsistencias evidentes.</small>}</article>
        <article className="panel application-policy-card"><h3><LockKeyhole /> Aplicación de pagos</h3>
          <label>Método<select value={policy.mode} onChange={(event) => setPolicy({ ...policy, mode: event.target.value as ApplicationMode })}>
            <option value="fifo">Factura más antigua</option><option value="proportional">Proporcional</option><option value="manual">Selección manual</option></select></label>
          <label><input type="checkbox" checked={policy.requireReference} onChange={(event) => setPolicy({ ...policy, requireReference: event.target.checked })} /> Exigir referencia</label>
          <label><input type="checkbox" checked={policy.allowOverpayment} onChange={(event) => setPolicy({ ...policy, allowOverpayment: event.target.checked })} /> Permitir saldo a favor</label></article>
        <article className={`panel daily-close-card ${closed ? "closed" : ""}`}><h3><CheckCircle2 /> Cierre {today}</h3>
          <span>{payments.length} pagos · {issues.length} observaciones · {invoices.filter((item) => item.status === "pending").length} pendientes</span>
          <button onClick={() => setClosed(true)} disabled={closed || issues.length > 0}>{closed ? "Cierre registrado" : issues.length ? "Resolver observaciones" : "Cerrar jornada"}</button></article>
      </aside>
    </div>
  </section>;
}
