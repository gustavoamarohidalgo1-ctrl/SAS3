import { useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import { TeamPanel } from "./TeamPanel";

export function SettingsTeamSection() {
  const { organizationMemberCount } = useCobraClaroSession();
  return (
    <div className="settings-section-grid">
      <div className="settings-section-intro panel">
        <h2>Equipo y permisos</h2>
        <p>{organizationMemberCount} miembros vinculados a esta organización.</p>
      </div>
      <TeamPanel />
    </div>
  );
}
