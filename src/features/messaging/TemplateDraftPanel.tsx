import { useState } from "react";
import { Braces, Save } from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";

export function TemplateDraftPanel() {
  const { runtime } = useCobraClaroSession();
  const { messageTemplateDrafts, saveMessageTemplateDraft,
    submitMessageTemplate } = useCobraClaroOperations();
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("es_PE");
  const [category, setCategory] = useState("UTILITY");
  const [body, setBody] = useState(
    "Hola {{contacto}}, te recordamos la factura {{factura}}.",
  );
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const variables = [...body.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/gu)]
    .map((match) => match[1]);
  const statusLabels = {
    draft: "Borrador",
    pending_provider: "Pendiente del proveedor",
    processing_provider: "Enviando al proveedor",
    retry_scheduled: "Reintento programado",
    approved: "Aprobada",
    rejected: "Rechazada",
    provider_rejected: "Rechazada por el proveedor",
    dead_letter: "Requiere intervención",
  } as const;
  return (
    <section className="panel template-draft-panel">
      <div className="advanced-heading"><div>
        <span className="eyebrow">PLANTILLAS</span>
        <h2>Editor y vista previa</h2>
      </div><Braces aria-hidden="true" /></div>
      <form className="commercial-form" onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setStatus("");
        void saveMessageTemplateDraft(name, language, category, body)
          .then(() => {
            setStatus("Borrador guardado y listo para revisión del proveedor.");
            setName("");
          })
          .catch((cause) => setStatus(cause instanceof Error
            ? cause.message : "No se pudo guardar la plantilla."))
          .finally(() => setBusy(false));
      }}>
        <label>Nombre técnico<input required
          pattern="[a-z][a-z0-9_]{2,79}" value={name}
          onChange={(event) => setName(event.target.value)} /></label>
        <label>Idioma<input required pattern="[a-z]{2}_[A-Z]{2}"
          value={language}
          onChange={(event) => setLanguage(event.target.value)} /></label>
        <label>Categoría<select value={category}
          onChange={(event) => setCategory(event.target.value)}>
          <option value="UTILITY">Utilidad</option>
          <option value="AUTHENTICATION">Autenticación</option>
          <option value="MARKETING">Marketing</option>
        </select></label>
        <button className="primary-button"
          disabled={runtime !== "supabase" || busy}>
          <Save size={16} /> Guardar
        </button>
        <label className="template-body-field">Contenido<textarea required
          minLength={10} maxLength={2000} value={body}
          onChange={(event) => setBody(event.target.value)} /></label>
      </form>
      <div className="template-preview">
        <strong>Vista previa</strong>
        <p>{body}</p>
        <small>Variables: {variables.join(", ") || "ninguna"}</small>
      </div>
      <div className="commercial-list">
        {messageTemplateDrafts.map((draft) => (
          <article key={draft.id}><div><strong>{draft.name}</strong>
            <small>{draft.language} · {statusLabels[draft.status]}
              {draft.failureReason ? ` · ${draft.failureReason}` : ""}
            </small></div>
            <span>{draft.variables.length} variables</span>
            {[
              "draft",
              "rejected",
              "provider_rejected",
              "dead_letter",
            ].includes(draft.status) && (
              <button disabled={busy} onClick={() => {
                setBusy(true);
                setStatus("");
                void submitMessageTemplate(draft.id)
                  .then(() => setStatus(
                    "Plantilla enviada al proveedor para aprobación.",
                  ))
                  .catch((cause) => setStatus(cause instanceof Error
                    ? cause.message : "No se pudo enviar la plantilla."))
                  .finally(() => setBusy(false));
              }}>Enviar a aprobación</button>
            )}
          </article>
        ))}
      </div>
      {status && <p className="form-status" role="status">{status}</p>}
    </section>
  );
}
