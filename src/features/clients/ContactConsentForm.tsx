import { useState } from "react";
import type { Client } from "../../domain/models";

type ConsentSource = "web_form" | "written" | "verbal_recorded" | "imported";

const sourceLabels: Record<ConsentSource, string> = {
  web_form: "Formulario web",
  written: "Documento escrito",
  verbal_recorded: "Autorización verbal grabada",
  imported: "Registro importado verificable",
};

export function ContactConsentForm({
  client,
  onCancel,
  onSubmit,
}: {
  client: Client;
  onCancel: () => void;
  onSubmit: (
    granted: boolean,
    source: ConsentSource,
    evidenceRef: string,
  ) => Promise<void>;
}) {
  const [granted, setGranted] = useState(!client.whatsappOptInAt);
  const [source, setSource] = useState<ConsentSource>("written");
  const [evidenceRef, setEvidenceRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="client-consent-form panel"
      aria-label={`Consentimiento de WhatsApp de ${client.name}`}
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        void onSubmit(granted, source, evidenceRef.trim())
          .then(onCancel)
          .catch((cause: unknown) =>
            setError(
              cause instanceof Error
                ? cause.message
                : "No se pudo registrar el consentimiento.",
            ),
          )
          .finally(() => setBusy(false));
      }}
    >
      <div>
        <span className="eyebrow">CONSENTIMIENTO AUDITABLE</span>
        <h3>{client.name}</h3>
        <p>
          Estado actual: {client.whatsappOptInAt
            ? `autorizado desde ${new Date(client.whatsappOptInAt)
                .toLocaleString("es-PE")}`
            : "sin autorización vigente"}.
        </p>
      </div>
      <label>
        Decisión
        <select value={granted ? "grant" : "revoke"}
          onChange={(event) => setGranted(event.target.value === "grant")}>
          <option value="grant">Otorgar autorización</option>
          <option value="revoke">Revocar autorización</option>
        </select>
      </label>
      <label>
        Fuente
        <select value={source}
          onChange={(event) => setSource(event.target.value as ConsentSource)}>
          {Object.entries(sourceLabels).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <label>
        Evidencia o referencia
        <input
          required
          minLength={3}
          maxLength={500}
          placeholder="Documento, grabación, ticket o URL verificable"
          value={evidenceRef}
          onChange={(event) => setEvidenceRef(event.target.value)}
        />
      </label>
      <div className="modal-actions">
        <button type="button" onClick={onCancel}>Cancelar</button>
        <button className="primary-button" disabled={busy}>
          {busy ? "Registrando…" : "Registrar evento"}
        </button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  );
}
