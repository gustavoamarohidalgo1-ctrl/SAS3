import { useRuntimeCapability } from "../../application/providers/CobraClaroCapabilities";
import { AuthoritativeReconciliationView } from "./AuthoritativeReconciliationView";
import { LocalReconciliationDemo } from "./LocalReconciliationDemo";

export function ReconciliationView() {
  const { runtime } = useRuntimeCapability();
  return runtime === "supabase" ? (
    <AuthoritativeReconciliationView />
  ) : (
    <LocalReconciliationDemo />
  );
}
