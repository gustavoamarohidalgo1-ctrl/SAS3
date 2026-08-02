import { useMemo, useState } from "react";
import type { CollectionRule, MessageTemplate } from "../../domain/models";

export function RuleEditor({
  initial,
  busy,
  onCancel,
  onSave,
  messageTemplates,
}: {
  initial?: CollectionRule;
  busy: boolean;
  onCancel: () => void;
  onSave: (rule: CollectionRule) => void;
  messageTemplates: MessageTemplate[];
}) {
  const [rule, setRule] = useState<CollectionRule>(
    initial ?? {
      id: `local-${crypto.randomUUID()}`,
      name: "Seguimiento preventivo",
      offsetDays: -3,
      channel: "task",
      active: true,
      requireHumanApproval: true,
      createdAt: new Date().toISOString(),
    },
  );
  const preview = useMemo(() => {
    const timing =
      rule.offsetDays < 0
        ? `${Math.abs(rule.offsetDays)} días antes del vencimiento`
        : rule.offsetDays === 0
          ? "el día del vencimiento"
          : `${rule.offsetDays} días después del vencimiento`;
    return `${rule.name}: ${timing}, mediante ${rule.channel}.`;
  }, [rule]);
  return (
    <form
      className="rule-editor panel"
      aria-label={initial ? "Editar estrategia" : "Crear estrategia"}
      onSubmit={(event) => {
        event.preventDefault();
        onSave(rule);
      }}
    >
      <label>
        Nombre
        <input required minLength={3} maxLength={100} value={rule.name}
          onChange={(event) => setRule({ ...rule, name: event.target.value })} />
      </label>
      <label>
        Días respecto al vencimiento
        <input type="number" min="-365" max="365" required
          value={rule.offsetDays}
          onChange={(event) =>
            setRule({ ...rule, offsetDays: Number(event.target.value) })
          } />
      </label>
      <label>
        Canal
        <select value={rule.channel}
          onChange={(event) =>
            setRule({
              ...rule,
              channel: event.target.value as CollectionRule["channel"],
            })
          }>
          <option value="task">Tarea humana</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="email">Correo</option>
        </select>
      </label>
      {rule.channel === "whatsapp" && (
        <label>
          Plantilla aprobada
          <select required value={rule.templateName ?? ""}
            onChange={(event) =>
              setRule({ ...rule, templateName: event.target.value })
            }>
            <option value="">Selecciona una plantilla</option>
            {messageTemplates.map((template) => (
              <option key={template.id} value={template.name}>
                {template.name} · {template.language}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="client-consent">
        <input type="checkbox" checked={rule.requireHumanApproval}
          onChange={(event) =>
            setRule({ ...rule, requireHumanApproval: event.target.checked })
          } />
        Requiere aprobación humana antes de enviar
      </label>
      <p className="rule-preview" role="status">{preview}</p>
      <div className="modal-actions">
        <button type="button" className="ghost-button" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="primary-button" disabled={busy}>
          {busy ? "Guardando…" : "Guardar paso"}
        </button>
      </div>
    </form>
  );
}
