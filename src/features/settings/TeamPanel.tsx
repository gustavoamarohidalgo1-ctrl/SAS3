import { useState } from "react";
import { UserPlus, Users } from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import { can } from "../../modules/identity/domain/permissions";
import type { MemberRole } from "../../domain/models";

const assignableRoles: Array<Exclude<MemberRole, "owner">> = [
  "admin",
  "collector",
  "sales",
];

export function TeamPanel() {
  const { user, runtime } = useCobraClaroSession();
  const { teamMembers, inviteMember, updateMemberRole } =
    useCobraClaroOperations();
  const [email, setEmail] = useState("");
  const [role, setRole] =
    useState<Exclude<MemberRole, "owner">>("collector");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const mayManage = Boolean(user && can(user.role, "team:manage"));
  const run = async (id: string, action: () => Promise<void>) => {
    setBusy(id);
    setMessage("");
    try {
      await action();
      setMessage("Cambio guardado correctamente.");
    } catch (cause) {
      setMessage(
        cause instanceof Error ? cause.message : "No se completó la acción.",
      );
    } finally {
      setBusy("");
    }
  };
  return (
    <section className="team-panel panel" aria-labelledby="team-title">
      <div className="advanced-heading">
        <div>
          <span className="eyebrow">EQUIPO Y PERMISOS</span>
          <h2 id="team-title">{teamMembers.length} miembros</h2>
        </div>
        <Users size={21} />
      </div>
      <div className="team-list">
        {teamMembers.map((member) => (
          <div key={member.id} className="team-member">
            <span className="conversation-avatar">
              {member.name.slice(0, 2)}
            </span>
            <strong>{member.name}</strong>
            <select
              aria-label={`Rol de ${member.name}`}
              value={member.role}
              disabled={
                !mayManage ||
                member.role === "owner" ||
                member.id === user?.id ||
                busy === member.id
              }
              onChange={(event) =>
                void run(member.id, () =>
                  updateMemberRole(
                    member.id,
                    event.target.value as Exclude<MemberRole, "owner">,
                  ),
                )
              }
            >
              {member.role === "owner" && <option value="owner">Propietario</option>}
              {assignableRoles.map((candidate) => (
                <option key={candidate} value={candidate}>
                  {candidate === "admin"
                    ? "Administrador"
                    : candidate === "collector"
                      ? "Cobrador"
                      : "Ventas"}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      {mayManage && (
        <form
          className="team-invite"
          onSubmit={(event) => {
            event.preventDefault();
            void run("invite", () => inviteMember(email, role)).then(() =>
              setEmail(""),
            );
          }}
        >
          <label>
            Correo del nuevo miembro
            <input type="email" required value={email}
              onChange={(event) => setEmail(event.target.value)} />
          </label>
          <label>
            Rol
            <select value={role}
              onChange={(event) =>
                setRole(event.target.value as Exclude<MemberRole, "owner">)
              }>
              {assignableRoles.map((candidate) => (
                <option key={candidate} value={candidate}>{candidate}</option>
              ))}
            </select>
          </label>
          <button className="primary-button" disabled={busy === "invite"}>
            <UserPlus size={16} />
            {runtime === "supabase" ? "Crear invitación" : "Requiere Supabase"}
          </button>
        </form>
      )}
      {message && <p role="status" className="form-status">{message}</p>}
    </section>
  );
}
