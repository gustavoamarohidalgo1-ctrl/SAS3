import { useState } from "react";
import { AlertTriangle, FileDown, ShieldCheck } from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroPortfolio,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import { PrivacyWorkQueuePanel } from "./PrivacyWorkQueuePanel";

type PrivacyType =
  | "access"
  | "correction"
  | "deletion"
  | "opposition"
  | "portability"
  | "export";

const requestLabels: Record<PrivacyType, string> = {
  access: "Acceso",
  correction: "Rectificación",
  deletion: "Cancelación",
  opposition: "Oposición",
  portability: "Portabilidad",
  export: "Exportación interna",
};

export function PrivacyPanel() {
  const { runtime } = useCobraClaroSession();
  const { clients } = useCobraClaroPortfolio();
  const { createPrivacyRequest, createPrivacyIncident } =
    useCobraClaroOperations();
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [requestType, setRequestType] = useState<PrivacyType>("access");
  const [note, setNote] = useState("");
  const [incidentSummary, setIncidentSummary] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setMessage("");
    try {
      await action();
      setMessage("Registro creado con plazo y auditoría verificables.");
    } catch (cause) {
      setMessage(
        cause instanceof Error ? cause.message : "No se registró la operación.",
      );
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="privacy-panel panel" aria-labelledby="privacy-title">
      <div className="advanced-heading">
        <div>
          <span className="eyebrow">PRIVACIDAD Y RESPUESTA</span>
          <h2 id="privacy-title">Derechos del titular</h2>
        </div>
        <ShieldCheck size={21} />
      </div>
      <p>
        Acceso usa 20 días hábiles; rectificación, cancelación y oposición
        usan 10. La identidad debe verificarse antes de entregar información.
      </p>
      <form
        className="privacy-request-form"
        onSubmit={(event) => {
          event.preventDefault();
          void run("request", () =>
            createPrivacyRequest(requestType, clientId, note),
          );
        }}
      >
        <label>
          Titular
          <select required value={clientId}
            onChange={(event) => setClientId(event.target.value)}>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>{client.name}</option>
            ))}
          </select>
        </label>
        <label>
          Derecho
          <select value={requestType}
            onChange={(event) =>
              setRequestType(event.target.value as PrivacyType)
            }>
            {Object.entries(requestLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label>
          Alcance y sustento
          <textarea maxLength={1000} value={note}
            onChange={(event) => setNote(event.target.value)} />
        </label>
        <button className="primary-button"
          disabled={runtime !== "supabase" || !clientId || Boolean(busy)}>
          <FileDown size={16} />
          {busy === "request" ? "Registrando…" : "Registrar solicitud"}
        </button>
      </form>

      <details className="privacy-incident-form">
        <summary><AlertTriangle size={16} /> Registrar incidente</summary>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run("incident", () =>
              createPrivacyIncident(new Date().toISOString(), incidentSummary),
            ).then(() => setIncidentSummary(""));
          }}
        >
          <label>
            Resumen del incidente
            <textarea required minLength={10} maxLength={2000}
              value={incidentSummary}
              onChange={(event) => setIncidentSummary(event.target.value)} />
          </label>
          <button className="danger-button"
            disabled={runtime !== "supabase" || Boolean(busy)}>
            {busy === "incident" ? "Registrando…" : "Iniciar plazo de 48 horas"}
          </button>
        </form>
      </details>
      {message && <p className="form-status" role="status">{message}</p>}
      <PrivacyWorkQueuePanel />
    </section>
  );
}
