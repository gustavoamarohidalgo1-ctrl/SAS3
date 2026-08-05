import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BookLock, Cable, FileCheck2, RefreshCw, Scale } from "lucide-react";
import { useCobraClaroOperations, useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import type { FinancialOperationsConsole as ConsoleData } from "../../domain/contracts/FinancialControl";

function money(value: number, currency: string) {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency }).format(value);
}

export function FinancialOperationsConsole() {
  const { runtime } = useCobraClaroSession();
  const { loadFinancialOperationsConsole, closeAccountingPeriod,
    reconcilePaymentSettlement, requestFinancialExport } = useCobraClaroOperations();
  const { requestFinancialEvidenceExport } = useCobraClaroOperations();
  const [data, setData] = useState<ConsoleData>();
  const [busy, setBusy] = useState<string>();
  const [message, setMessage] = useState<string>();
  const load = useCallback(async () => {
    if (!loadFinancialOperationsConsole) return;
    setBusy("load");
    try { setData(await loadFinancialOperationsConsole()); setMessage(undefined); }
    catch (error) { setMessage(error instanceof Error ? error.message : "No se pudo cargar la consola."); }
    finally { setBusy(undefined); }
  }, [loadFinancialOperationsConsole]);
  useEffect(() => {
    if (runtime !== "supabase") return undefined;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, runtime]);
  if (runtime !== "supabase" || !loadFinancialOperationsConsole) return null;

  async function run(id: string, action: () => Promise<unknown>, success: string) {
    setBusy(id); setMessage(undefined);
    try { await action(); setMessage(success); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "La operación no se completó."); }
    finally { setBusy(undefined); }
  }
  return <section className="advanced-suite financial-operations-console">
    <header className="suite-heading"><div><span className="eyebrow">CONTROL FINANCIERO AUTORITATIVO</span>
      <h2>Liquidaciones, cierres y evidencia operativa</h2>
      <p>Datos del libro mayor y del proveedor, sin estados locales simulados.</p></div>
      <button className="secondary-button" disabled={busy === "load"} onClick={() => void load()}>
        <RefreshCw size={17} /> Actualizar</button></header>
    {message && <div className="import-result">{message}</div>}
    {!data && busy === "load" && <div className="advanced-empty">Cargando control financiero…</div>}
    {data && <div className="advanced-grid operations-grid">
      <article className="panel advanced-panel"><h3><Scale /> Liquidaciones</h3>
        <div className="task-list">{data.settlements.map((item) => <div className="task-item" key={item.id}>
          <span className={`status-badge ${item.status}`}>{item.status}</span><div><strong>{item.reference}</strong>
            <span>{money(item.grossAmount, item.currency)} bruto · {money(item.feeAmount + item.taxAmount, item.currency)} costos · {money(item.netAmount, item.currency)} neto</span></div>
          {item.status === "imported" && reconcilePaymentSettlement && <button disabled={busy === item.id}
            onClick={() => void run(item.id, () => reconcilePaymentSettlement(item.id), "Liquidación conciliada y contabilizada.")}>Conciliar</button>}</div>)}
          {!data.settlements.length && <div className="advanced-empty">No hay liquidaciones importadas.</div>}</div></article>
      <article className="panel advanced-panel"><h3><BookLock /> Periodos contables</h3>
        <div className="task-list">{data.periods.map((period) => <div className="task-item" key={period.id}>
          <span className={`status-badge ${period.status}`}>{period.status}</span><div><strong>{period.startsOn} — {period.endsOn}</strong>
            <span>{period.ledgerRootHash ? `Raíz ${period.ledgerRootHash.slice(0, 12)}…` : "Raíz pendiente de cierre"}</span></div>
          {period.status === "open" && closeAccountingPeriod && <button disabled={busy === period.id}
            onClick={() => void run(period.id, () => closeAccountingPeriod(period.id,
              "Cierre contable validado desde la consola operativa"), "Periodo cerrado con raíz verificable.")}>Cerrar</button>}
          {period.status === "closed" && requestFinancialExport && <button disabled={busy === period.id}
            onClick={() => void run(period.id, () => requestFinancialExport(period.id, "download"),
              "Exportación contable encolada.")}>Exportar</button>}</div>)}</div>
          {data.periods.filter((period) => period.status === "closed").map((period) =>
            requestFinancialEvidenceExport && <button className="secondary-button" key={`evidence:${period.id}`}
              disabled={busy === `evidence:${period.id}`} onClick={() => void run(`evidence:${period.id}`,
                () => requestFinancialEvidenceExport(period.id), "Paquete de evidencia enviado a firma externa.")}>Evidencia firmada {period.endsOn}</button>)}</article>
      <article className="panel advanced-panel"><h3><AlertTriangle /> Contracargos e incidentes</h3>
        <div className="task-list">{data.chargebacks.slice(0, 5).map((item) => <div className="task-item" key={item.id}>
          <span className="status-badge warning">{item.status}</span><div><strong>{item.providerCaseId}</strong>
            <span>{money(item.amount, item.currency)} · {item.evidenceCount} evidencias{item.evidenceDueAt ? ` · vence ${item.evidenceDueAt.slice(0, 10)}` : ""}</span></div></div>)}
          {data.incidents.slice(0, 5).map((item) => <div className="task-item" key={item.id}>
            <span className={`status-badge ${item.severity}`}>{item.severity}</span><div><strong>{item.summary}</strong>
              <span>{item.type} · {item.status}</span></div></div>)}
          {!data.chargebacks.length && !data.incidents.length && <div className="advanced-empty">Sin incidentes financieros abiertos.</div>}</div></article>
      <article className="panel advanced-panel"><h3><Cable /> Proveedores y exportaciones</h3>
        <div className="task-list">{data.providers.map((item) => <div className="task-item" key={item.providerKey}>
          <span className={`status-badge ${item.state}`}>{item.state}</span><div><strong>{item.providerKey}</strong>
            <span>{item.consecutiveFailures} fallos consecutivos{item.retryAfter ? ` · reintento ${new Date(item.retryAfter).toLocaleTimeString("es-PE")}` : ""}</span></div></div>)}
          {data.exports.slice(0, 5).map((item) => <div className="task-item" key={item.id}>
            <FileCheck2 size={18} /><div><strong>Exportación {item.erpKey}</strong><span>{item.status}{item.sha256 ? ` · SHA-256 ${item.sha256.slice(0, 12)}…` : ""}</span></div></div>)}
          {data.evidenceExports.slice(0, 5).map((item) => <div className="task-item" key={item.id}>
            <FileCheck2 size={18} /><div><strong>Evidencia de periodo</strong><span>{item.status}{item.signatureReference ? ` · firma ${item.signatureReference}` : item.lastError ? ` · ${item.lastError}` : ""}</span></div></div>)}
          {!data.providers.length && !data.exports.length && !data.evidenceExports.length && <div className="advanced-empty">Sin actividad de proveedores o exportaciones.</div>}</div></article>
    </div>}
  </section>;
}
