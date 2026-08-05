import { useEffect, useState } from "react";
import type { Client } from "../../../domain/models";
import { scopedStorageKey, usePersistenceScope } from "../../../shared/hooks/PersistenceScopeContext";

const invoiceDraftKey = "cobraclaro:new-invoice-draft";

interface InvoiceDraftForm {
  number: string;
  clientId: string;
  dueAt: string;
  amount: string;
}

function initialInvoiceForm(
  clients: Client[],
  draftKey: string,
  preferencesKey: string,
): InvoiceDraftForm {
  const fallback = {
    number: "",
    clientId: clients[0]?.id ?? "",
    dueAt: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10),
    amount: "",
  };
  try {
    const preferences = JSON.parse(window.localStorage?.getItem(
      preferencesKey,
    ) ?? "{}");
    if (preferences.recoverDrafts === false) return fallback;
    const saved = JSON.parse(window.localStorage?.getItem(draftKey) ?? "null") as
      Partial<InvoiceDraftForm> | null;
    return { ...fallback, ...(saved ?? {}) };
  } catch {
    return fallback;
  }
}

export function useInvoiceDraftForm(clients: Client[]) {
  const scope = usePersistenceScope();
  const draftKey = scopedStorageKey(invoiceDraftKey, scope);
  const preferencesKey = scopedStorageKey("cobraclaro:experience-preferences", scope);
  const [form, setForm] = useState(() =>
    initialInvoiceForm(clients, draftKey, preferencesKey));
  useEffect(() => {
    try { window.localStorage?.setItem(draftKey, JSON.stringify(form)); }
    catch { /* El borrador local es opcional. */ }
  }, [draftKey, form]);
  const completedFields = [form.number.trim(), form.clientId, form.amount, form.dueAt]
    .filter(Boolean).length;
  return {
    form,
    setForm,
    completedFields,
    clearDraft: () => window.localStorage?.removeItem(draftKey),
  };
}
