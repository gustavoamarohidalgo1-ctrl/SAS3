import { useEffect, useRef, useState } from "react";
import type { Invoice, PaymentMethod } from "../../domain/models";

interface PendingBulkPayment {
  invoiceIds: string[];
  method: PaymentMethod;
  reference: string;
  executeAt: number;
}

export function useDeferredBulkPayments({
  invoices, registerBulkPayments, onComplete, onError,
}: {
  invoices: Invoice[];
  registerBulkPayments: (
    ids: string[], method: PaymentMethod, reference: string,
  ) => Promise<void>;
  onComplete: (count: number) => void;
  onError: (cause: unknown) => void;
}) {
  const [pending, setPending] = useState<PendingBulkPayment>();
  const executeRef = useRef(registerBulkPayments);
  const completeRef = useRef(onComplete);
  const errorRef = useRef(onError);
  useEffect(() => { executeRef.current = registerBulkPayments; }, [registerBulkPayments]);
  useEffect(() => { completeRef.current = onComplete; }, [onComplete]);
  useEffect(() => { errorRef.current = onError; }, [onError]);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          await executeRef.current(
            pending.invoiceIds,
            pending.method,
            pending.reference,
          );
          completeRef.current(pending.invoiceIds.length);
        } catch (cause) { errorRef.current(cause); }
        finally { setPending(undefined); }
      })();
    }, Math.max(0, pending.executeAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [pending]);
  const schedule = async (invoiceIds: string[], method: PaymentMethod, reference: string) => {
    if (pending) throw new Error("Ya existe un lote pendiente de confirmación.");
    const openIds = invoiceIds.filter((invoiceId) => invoices.some((invoice) =>
      invoice.id === invoiceId && !["paid", "cancelled"].includes(invoice.status)));
    if (!openIds.length || openIds.length !== new Set(openIds).size) {
      throw new Error("El lote debe contener facturas abiertas y únicas.");
    }
    setPending({ invoiceIds: openIds, method, reference, executeAt: Date.now() + 8_000 });
  };
  return { pending, schedule, undo: () => setPending(undefined) };
}
