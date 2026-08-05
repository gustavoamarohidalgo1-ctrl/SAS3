export interface WorkspaceBrand {
  productName: string;
  portalTitle: string;
  accent: string;
  logoDataUrl: string;
  customDomain: string;
  legalFooter: string;
  visualPreset: "classic" | "executive" | "contrast";
  cornerStyle: "soft" | "structured";
}

export const workspaceBrandStorageKey = "cobraclaro:workspace-brand";
export const workspaceBrandEvent = "cobraclaro:brand-change";

export const defaultWorkspaceBrand: WorkspaceBrand = {
  productName: "CobraClaro",
  portalTitle: "Portal de pagos",
  accent: "#1769aa",
  logoDataUrl: "",
  customDomain: "pagos.cobraclaro.app",
  legalFooter: "Portal seguro para consultar y gestionar tus saldos por cobrar.",
  visualPreset: "executive",
  cornerStyle: "soft",
};

export function loadWorkspaceBrand(storageKey = workspaceBrandStorageKey): WorkspaceBrand {
  try {
    const stored = JSON.parse(
      window.localStorage?.getItem(storageKey) ?? "null",
    );
    return { ...defaultWorkspaceBrand, ...(stored ?? {}) };
  } catch {
    return defaultWorkspaceBrand;
  }
}

export function saveWorkspaceBrand(
  value: WorkspaceBrand,
  storageKey = workspaceBrandStorageKey,
) {
  try { window.localStorage?.setItem(storageKey, JSON.stringify(value)); }
  catch { /* La personalización local es opcional. */ }
  window.dispatchEvent(new CustomEvent(workspaceBrandEvent, { detail: value }));
}
