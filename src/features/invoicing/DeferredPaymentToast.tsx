import { RotateCcw } from "lucide-react";

export function DeferredPaymentToast({ count, onUndo }: {
  count: number;
  onUndo: () => void;
}) {
  return <aside className="toast deferred-payment-toast" role="status" aria-live="polite">
    <span><strong>{count} pagos programados</strong><small>Se registrarán en 8 segundos.</small></span>
    <button onClick={onUndo}><RotateCcw size={15} /> Deshacer</button>
  </aside>;
}
