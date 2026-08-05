import { useState } from "react";
import { CreditCard, FileCheck2, KeyRound, RadioTower, RefreshCw } from "lucide-react";
import { useCobraClaroPortfolio, useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { usePersistentObject } from "../../shared/hooks/usePersistentObject";
import { formatMoney } from "../../shared/lib/formatters";
import { CustomerEngagementHub } from "./CustomerEngagementHub";

interface PaymentAttempt { id: string; invoiceId: string; provider: string; amount: number;
  status: "initiated" | "pending" | "confirmed" | "failed" | "refunded" | "reconciled"; createdAt: string; }
interface ReceiptEvidence { id: string; name: string; checksum: string; status: "pending_review" | "verified"; }

export function PortalExperienceSuite() {
  const { invoices } = useCobraClaroPortfolio();
  const { currency, runtime } = useCobraClaroSession();
  const [gateway, setGateway] = usePersistentObject("cobraclaro:payment-orchestrator", {
    provider: "sandbox", fallback: "manual-transfer", webhookVerified: false,
  });
  const [attempts, setAttempts] = usePersistentList<PaymentAttempt>("cobraclaro:payment-attempts", []);
  const [receipts, setReceipts] = usePersistentList<ReceiptEvidence>("cobraclaro:receipt-evidence", []);
  const [session, setSession] = useState<{ token: string; expiresAt: string; revoked: boolean }>();
  const open = invoices.find((invoice) => !["paid", "cancelled"].includes(invoice.status));
  const advance = (attempt: PaymentAttempt) => {
    const order: PaymentAttempt["status"][] = ["initiated", "pending", "confirmed", "reconciled"];
    const next = order[Math.min(order.length - 1, order.indexOf(attempt.status) + 1)] ?? "pending";
    setAttempts(attempts.map((item) => item.id === attempt.id ? { ...item, status: next } : item));
  };
  const receipt = async (file?: File) => {
    if (!file) return;
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    const checksum = [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
    setReceipts([...receipts, { id: crypto.randomUUID(), name: file.name, checksum, status: "pending_review" }]);
  };
  return <>
    <CustomerEngagementHub />
    <section className="advanced-suite portal-trust-payment-center">
      <header className="suite-heading"><div><span className="eyebrow">PORTAL PRODUCTIVO</span>
        <h2>Sesión, pagos y comprobantes trazables</h2><p>El sandbox representa el ciclo completo sin procesar dinero real.</p></div><CreditCard /></header>
      <div className="suite-grid">
        <article className="panel suite-card magic-session-card"><h3><KeyRound /> Enlace mágico</h3>
          <button onClick={() => { const expires = new Date(Date.now() + 15 * 60_000);
            setSession({ token: crypto.randomUUID(), expiresAt: expires.toISOString(), revoked: false });
          }}>Crear sesión temporal</button>{session && <div><strong>{session.revoked ? "Sesión revocada" : "Sesión activa"}</strong>
            <small>Expira {new Date(session.expiresAt).toLocaleTimeString()}</small><code>{session.token.slice(0, 8)}••••</code>
            <button onClick={() => setSession({ ...session, revoked: true })}>Revocar</button></div>}
          <small>{runtime === "supabase" ? "La emisión real se valida en backend." : "Demostración local sin identidad remota."}</small></article>
        <article className="panel suite-card payment-orchestrator-card"><h3><RadioTower /> Orquestador de pagos</h3>
          <label>Proveedor<select value={gateway.provider} onChange={(event) => setGateway({ ...gateway, provider: event.target.value })}>
            <option value="sandbox">Sandbox CobraClaro</option><option value="niubiz">Niubiz</option><option value="culqi">Culqi</option><option value="mercadopago">Mercado Pago</option></select></label>
          <label>Respaldo<select value={gateway.fallback} onChange={(event) => setGateway({ ...gateway, fallback: event.target.value })}>
            <option value="manual-transfer">Transferencia manual</option><option value="second-provider">Proveedor secundario</option></select></label>
          <button disabled={!open} onClick={() => open && setAttempts([...attempts, { id: crypto.randomUUID(), invoiceId: open.id,
            provider: gateway.provider, amount: open.outstandingAmount ?? open.amount, status: "initiated", createdAt: new Date().toISOString() }])}>Simular pago</button></article>
        <article className="panel suite-card payment-lifecycle-card"><h3><RefreshCw /> Ciclo del pago</h3>
          {attempts.slice(-4).reverse().map((attempt) => <div key={attempt.id}><span><b>{attempt.status}</b>
            <small>{attempt.provider} · {formatMoney(attempt.amount, currency)}</small></span>
            <button disabled={["reconciled", "failed", "refunded"].includes(attempt.status)} onClick={() => advance(attempt)}>Avanzar estado</button></div>)}
          {!attempts.length && <p>Sin intentos en el sandbox.</p>}</article>
        <article className="panel suite-card receipt-verification-card"><h3><FileCheck2 /> Comprobantes verificables</h3>
          <label>Adjuntar comprobante<input type="file" accept="image/*,application/pdf" onChange={(event) => void receipt(event.target.files?.[0])} /></label>
          {receipts.map((item) => <div key={item.id}><span><b>{item.name}</b><code>SHA-256 {item.checksum.slice(0, 12)}…</code></span>
            <button onClick={() => setReceipts(receipts.map((receiptItem) => receiptItem.id === item.id ? { ...receiptItem, status: "verified" } : receiptItem))}>{item.status === "verified" ? "Verificado" : "Verificar"}</button></div>)}</article>
      </div>
    </section>
  </>;
}
