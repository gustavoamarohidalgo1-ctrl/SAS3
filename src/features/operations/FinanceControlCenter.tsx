import { useEffect, useMemo, useState } from "react";
import { CalendarDays, FileArchive, GitPullRequestArrow, Paperclip, Scale, WandSparkles } from "lucide-react";
import { useCobraClaroOperations, useCobraClaroPortfolio, useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import type { FinancialApprovalItem } from "../../domain/contracts/FinancialControl";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { formatMoney } from "../../shared/lib/formatters";
import { allocatePayment, previewImport } from "../../domain/advanced-operations";

interface FinancialRequest {
  id: string;
  kind: "allocation" | "credit-note" | "write-off" | "refund" | "credit-balance" | "reversal";
  detail: string;
  amount: number;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}
interface ImportBatch { id: string; name: string; rows: number; valid: number; status: "preview" | "applied" | "rolled-back"; }
interface MatchRule { id: string; pattern: string; destination: string; confidence: number; }

export function FinanceControlCenter() {
  const { clients, invoices, payments, promises } = useCobraClaroPortfolio();
  const { currency, runtime } = useCobraClaroSession();
  const { loadFinancialApprovalQueue, requestFinancialApproval,
    decideFinancialApproval, requestPaymentRefund,
    detectPaymentReconciliationExceptions } = useCobraClaroOperations();
  const [requests, setRequests] = usePersistentList<FinancialRequest>("cobraclaro:financial-requests", []);
  const [batches, setBatches] = usePersistentList<ImportBatch>("cobraclaro:import-batches", []);
  const [rules, setRules] = usePersistentList<MatchRule>("cobraclaro:match-rules", []);
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [amount, setAmount] = useState(0);
  const [requestKind, setRequestKind] = useState<FinancialRequest["kind"]>("credit-note");
  const [reason, setReason] = useState("");
  const [csv, setCsv] = useState("");
  const [rulePattern, setRulePattern] = useState("");
  const [serverRequests, setServerRequests] = useState<FinancialApprovalItem[]>([]);
  const [status, setStatus] = useState("");
  const connectedApprovals = runtime === "supabase" && Boolean(
    loadFinancialApprovalQueue && requestFinancialApproval,
  );
  const selectedInvoices = invoices.filter((invoice) => invoice.clientId === clientId);
  const allocations = useMemo(() => allocatePayment(selectedInvoices, amount), [amount, selectedInvoices]);
  const refreshApprovals = async () => {
    if (connectedApprovals && loadFinancialApprovalQueue) {
      setServerRequests(await loadFinancialApprovalQueue());
    }
  };
  useEffect(() => {
    let active = true;
    if (connectedApprovals && loadFinancialApprovalQueue) {
      void loadFinancialApprovalQueue().then((items) => {
        if (active) setServerRequests(items);
      }).catch((cause: unknown) => {
        if (active) setStatus(cause instanceof Error ? cause.message : "No se cargaron las aprobaciones.");
      });
    }
    return () => { active = false; };
  }, [connectedApprovals, loadFinancialApprovalQueue]);
  const queue = async (kind: FinancialRequest["kind"], detail: string, requestAmount: number) => {
    if (connectedApprovals && requestFinancialApproval) {
      await requestFinancialApproval({
        operation: kind === "allocation" ? "bulk_payment" : "payment_reversal",
        payload: { kind, clientId, allocations, reason: detail }, amount: requestAmount,
        currency, rationale: detail.length >= 10 ? detail : `Operación financiera: ${detail}`,
        commandId: crypto.randomUUID(),
      });
      await refreshApprovals(); setStatus("Solicitud enviada a aprobación autoritativa.");
      return;
    }
    setRequests([...requests, { id: crypto.randomUUID(), kind, detail, amount: requestAmount,
      status: "pending", createdAt: new Date().toISOString() }]);
  };
  const decide = async (id: string, decision: "approve" | "reject") => {
    if (!decideFinancialApproval) return;
    await decideFinancialApproval(id, decision, "Decisión revisada desde el centro financiero");
    await refreshApprovals();
  };
  const importPreview = previewImport(csv);
  const attachments = usePersistentList<{ id: string; name: string; size: number }>(
    "cobraclaro:financial-attachments", [],
  );
  const [files, setFiles] = attachments;

  return <section className="advanced-suite finance-control-center">
    <header className="suite-heading"><div><span className="eyebrow">CONTROL FINANCIERO</span>
      <h2>Operaciones sensibles con revisión</h2><p>Las solicitudes quedan trazadas; {runtime === "supabase"
        ? "el gateway autoritativo decide su aplicación" : "en demo permanecen como borradores locales"}.</p></div><Scale /></header>
    <div className="suite-grid">
      <article className="panel suite-card"><h3><GitPullRequestArrow /> Distribuir un pago</h3>
        <label>Cliente<select value={clientId} onChange={(event) => setClientId(event.target.value)}>
          {clients.map((client) => <option value={client.id} key={client.id}>{client.name}</option>)}</select></label>
        <label>Importe<input type="number" min="0" value={amount || ""}
          onChange={(event) => setAmount(Number(event.target.value))} /></label>
        <div className="allocation-preview">{allocations.map((item) => <span key={item.invoiceId}>
          <b>{item.invoiceNumber}</b>{formatMoney(item.amount, currency)} · saldo {formatMoney(item.remaining, currency)}</span>)}</div>
        <button disabled={!allocations.length} onClick={() => void queue("allocation",
          `${allocations.length} facturas de ${clients.find((item) => item.id === clientId)?.name}`, amount)}>Enviar a aprobación</button>
      </article>
      <article className="panel suite-card"><h3><WandSparkles /> Ajuste o reversión</h3>
        <label>Operación<select value={requestKind} onChange={(event) => setRequestKind(event.target.value as FinancialRequest["kind"])}>
          <option value="credit-note">Nota de crédito</option><option value="write-off">Castigo</option>
          <option value="refund">Devolución</option><option value="credit-balance">Saldo a favor</option>
          <option value="reversal">Reversión de pago</option></select></label>
        <label>Justificación financiera<textarea value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        <button disabled={!reason.trim() || amount <= 0} onClick={() => {
          if (runtime === "supabase" && requestKind === "refund" && requestPaymentRefund && payments[0]) {
            void requestPaymentRefund(payments[0].id, amount, reason).then(() =>
              setStatus("Devolución enviada a aprobación.")).catch((cause) =>
              setStatus(cause instanceof Error ? cause.message : "No se creó la devolución."));
          } else void queue(requestKind, reason, amount);
          setReason("");
        }}>Crear solicitud</button>
        <small>{payments.length} pagos disponibles para trazabilidad.</small>
      </article>
      <article className="panel suite-card"><h3><CalendarDays /> Calendario de promesas</h3>
        <div className="promise-calendar">{[...promises].sort((a, b) => a.promisedFor.localeCompare(b.promisedFor)).slice(0, 8)
          .map((promise) => <span key={promise.id}><time>{promise.promisedFor}</time><b>{formatMoney(promise.promisedAmount, promise.currency)}</b>
            <small>{promise.status}</small></span>)}</div>
        {!promises.length && <p>Sin promesas registradas.</p>}
      </article>
      <article className="panel suite-card"><h3><Paperclip /> Evidencia adjunta</h3>
        <input aria-label="Adjuntar evidencia financiera" type="file" multiple onChange={(event) => {
          const next = [...(event.target.files ?? [])].map((file) => ({ id: crypto.randomUUID(), name: file.name, size: file.size }));
          setFiles([...files, ...next]);
        }} />
        {files.map((file) => <span className="file-chip" key={file.id}>{file.name} · {Math.ceil(file.size / 1024)} KB
          <button aria-label={`Quitar ${file.name}`} onClick={() => setFiles(files.filter((item) => item.id !== file.id))}>×</button></span>)}
      </article>
      <article className="panel suite-card"><h3><FileArchive /> Importación reversible</h3>
        <textarea value={csv} onChange={(event) => setCsv(event.target.value)} placeholder="ruc,factura,monto,vencimiento…" />
        <p>{importPreview.valid}/{importPreview.rows} filas válidas {importPreview.errors.join(" · ")}</p>
        <button disabled={!importPreview.valid || importPreview.errors.length > 0} onClick={() => {
          setBatches([...batches, { id: crypto.randomUUID(), name: `Lote ${batches.length + 1}`,
            rows: importPreview.rows, valid: importPreview.valid, status: "preview" }]); setCsv("");
        }}>Guardar vista previa</button>
        {batches.map((batch) => <span className="batch-row" key={batch.id}><b>{batch.name}</b>{batch.rows} filas · {batch.status}
          <button onClick={() => setBatches(batches.map((item) => item.id === batch.id
            ? { ...item, status: item.status === "rolled-back" ? "preview" : "rolled-back" } : item))}>
            {batch.status === "rolled-back" ? "Restaurar" : "Revertir"}</button></span>)}
      </article>
      <article className="panel suite-card"><h3><WandSparkles /> Reglas de conciliación</h3>
        <label>Patrón<input value={rulePattern} onChange={(event) => setRulePattern(event.target.value)} placeholder="Ej. RUC + factura" /></label>
        <button disabled={!rulePattern.trim()} onClick={() => { setRules([...rules, { id: crypto.randomUUID(), pattern: rulePattern,
          destination: "Factura abierta más antigua", confidence: 85 }]); setRulePattern(""); }}>Aprender regla</button>
        {rules.map((rule) => <span className="rule-row" key={rule.id}><b>{rule.pattern}</b>{rule.destination}<em>{rule.confidence}%</em></span>)}
        {runtime === "supabase" && detectPaymentReconciliationExceptions && <button
          onClick={() => void detectPaymentReconciliationExceptions().then((count) =>
            setStatus(`${count} excepciones nuevas detectadas.`))}>Conciliar pasarela ahora</button>}
      </article>
    </div>
    {status && <p className="form-status" role="status">{status}</p>}
    {connectedApprovals ? <div className="approval-strip"><strong>
      {serverRequests.filter((item) => item.status === "pending").length} aprobaciones pendientes</strong>
      {serverRequests.slice(0, 5).map((request) => <span key={request.id}>
        {request.operation} · {formatMoney(request.amount, currency)} · {request.requestedBy}
        {request.status === "pending" && <><button onClick={() => void decide(request.id, "approve")}>Aprobar con MFA</button>
          <button onClick={() => void decide(request.id, "reject")}>Rechazar</button></>}</span>)}</div>
      : <div className="approval-strip"><strong>{requests.filter((item) => item.status === "pending").length} aprobaciones pendientes</strong>
        {requests.slice(-5).reverse().map((request) => <span key={request.id}>{request.kind} · {formatMoney(request.amount, currency)}
          <button onClick={() => setRequests(requests.map((item) => item.id === request.id ? { ...item, status: "approved" } : item))}>Aprobar</button>
          <button onClick={() => setRequests(requests.map((item) => item.id === request.id ? { ...item, status: "rejected" } : item))}>Rechazar</button></span>)}</div>}
  </section>;
}
