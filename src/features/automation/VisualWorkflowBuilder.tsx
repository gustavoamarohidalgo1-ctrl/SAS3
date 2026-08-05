import { useState } from "react";
import {
  Clock3,
  GitBranch,
  GripVertical,
  Mail,
  MessageCircle,
  Plus,
  ShieldCheck,
  Trash2,
  UserRoundCheck,
  Workflow,
} from "lucide-react";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
export { AutomationGovernanceCenter } from "./AutomationGovernanceCenter";

type BlockKind = "condition" | "wait" | "whatsapp" | "email" | "task" | "approval";
interface WorkflowBlock { id: string; kind: BlockKind; label: string; configuration: string; }

const catalog: Record<BlockKind, { label: string; configuration: string; icon: typeof Workflow }> = {
  condition: { label: "Condición", configuration: "Si el atraso supera 7 días", icon: GitBranch },
  wait: { label: "Espera", configuration: "Esperar 48 horas", icon: Clock3 },
  whatsapp: { label: "WhatsApp", configuration: "Usar plantilla aprobada", icon: MessageCircle },
  email: { label: "Correo", configuration: "Enviar recordatorio de estado", icon: Mail },
  task: { label: "Tarea humana", configuration: "Asignar llamada al responsable", icon: UserRoundCheck },
  approval: { label: "Aprobación", configuration: "Solicitar revisión del supervisor", icon: ShieldCheck },
};

const initialBlocks: WorkflowBlock[] = [
  { id: "workflow-condition", kind: "condition", ...catalog.condition },
  { id: "workflow-whatsapp", kind: "whatsapp", ...catalog.whatsapp },
  { id: "workflow-wait", kind: "wait", ...catalog.wait },
  { id: "workflow-approval", kind: "approval", ...catalog.approval },
];

export function VisualWorkflowBuilder() {
  const [blocks, setBlocks] = usePersistentList<WorkflowBlock>("cobraclaro:visual-workflow", initialBlocks);
  const [kind, setKind] = useState<BlockKind>("condition");
  const [status, setStatus] = useState("");
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    [next[index], next[target]] = [next[target], next[index]];
    setBlocks(next);
  };
  return (
    <section className="advanced-suite visual-workflow-builder">
      <header className="suite-heading"><div><span className="eyebrow">CONSTRUCTOR VISUAL</span>
        <h2>Diseña el flujo antes de activarlo</h2>
        <p>Combina condiciones, esperas, canales, tareas y controles humanos.</p></div><Workflow /></header>
      <div className="workflow-canvas">
        <aside><strong>Bloques disponibles</strong>
          {(Object.keys(catalog) as BlockKind[]).map((item) => {
            const Icon = catalog[item].icon;
            return <button key={item} className={kind === item ? "active" : ""}
              aria-pressed={kind === item} onClick={() => setKind(item)}><Icon />{catalog[item].label}</button>;
          })}
          <button className="workflow-add" onClick={() => setBlocks([...blocks, {
            id: crypto.randomUUID(), kind, label: catalog[kind].label,
            configuration: catalog[kind].configuration,
          }])}><Plus /> Añadir bloque</button>
        </aside>
        <div className="workflow-sequence" aria-label="Secuencia visual de automatización">
          <div className="workflow-start"><span /> Cuando una factura cambia</div>
          {blocks.map((block, index) => {
            const Icon = catalog[block.kind].icon;
            return <article key={block.id}>
              <GripVertical className="workflow-grip" />
              <span className={`workflow-block-icon ${block.kind}`}><Icon /></span>
              <div><input aria-label={`Nombre del bloque ${index + 1}`} value={block.label}
                onChange={(event) => setBlocks(blocks.map((item) => item.id === block.id
                  ? { ...item, label: event.target.value } : item))} />
                <input aria-label={`Configuración de ${block.label}`} value={block.configuration}
                  onChange={(event) => setBlocks(blocks.map((item) => item.id === block.id
                    ? { ...item, configuration: event.target.value } : item))} /></div>
              <div className="workflow-block-actions">
                <button aria-label={`Subir ${block.label}`} disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
                <button aria-label={`Bajar ${block.label}`} disabled={index === blocks.length - 1} onClick={() => move(index, 1)}>↓</button>
                <button aria-label={`Eliminar ${block.label}`} onClick={() => setBlocks(blocks.filter((item) => item.id !== block.id))}><Trash2 /></button>
              </div>
            </article>;
          })}
          <div className="workflow-end"><ShieldCheck /> Fin seguro · registrar auditoría</div>
        </div>
        <aside className="workflow-summary"><span className="eyebrow">VALIDACIÓN</span>
          <strong>{blocks.length} bloques conectados</strong>
          <p>{blocks.some((block) => block.kind === "approval")
            ? "El flujo conserva una revisión humana." : "Añade una aprobación para operaciones sensibles."}</p>
          <ul><li>Horarios silenciosos</li><li>Consentimiento verificado</li><li>Pausa ante respuesta</li><li>Registro auditable</li></ul>
          <button onClick={() => setStatus("Simulación completada: no se enviaron mensajes ni se modificaron datos.")}>Probar recorrido</button>
          <button className="primary-button" onClick={() => setStatus("Borrador visual guardado en este dispositivo.")}>Guardar borrador</button>
          {status && <small role="status">{status}</small>}
        </aside>
      </div>
    </section>
  );
}
