import { ApiClientPanel } from "./ApiClientPanel";
import { MfaPanel } from "./MfaPanel";
import { SecurityControlCenter } from "./SecurityControlCenter";
import { TrustGovernanceCenter } from "./TrustGovernanceCenter";

export function SettingsSecuritySection() {
  return (
    <div className="settings-section-grid">
      <ApiClientPanel />
      <MfaPanel />
      <SecurityControlCenter />
      <TrustGovernanceCenter />
    </div>
  );
}
