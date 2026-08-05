import { useState } from "react";
import { Pencil, Plus, ShieldCheck, Workflow } from "lucide-react";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { useAutomationCapability } from "../../application/providers/CobraClaroCapabilities";
import type { CollectionRule } from "../../domain/models";
import { collectionChannelLabel, initialLocalStrategies } from "./localAutomation";
import { RuleEditor } from "./RuleEditor";
import { AutomationGovernanceCenter, VisualWorkflowBuilder } from "./VisualWorkflowBuilder";
import { LocalDraftNotice } from "../../shared/components/LocalDraftNotice";
export function AutomationView() {
  const { runtime, collectionRules, messageTemplates, saveCollectionRule } = useAutomationCapability();
  const [busyId, setBusyId] = useState<string>();
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState<CollectionRule | null>();
  const [localStrategies, setLocalStrategies] =
    usePersistentList<CollectionRule>("cobraclaro-strategies", initialLocalStrategies);
  const strategies = runtime === "supabase" ? collectionRules : localStrategies;
  async function persist(strategy: CollectionRule) {
    setBusyId(strategy.id);
    setError(undefined);
    try {
      await saveCollectionRule({
        id: strategy.id.startsWith("local-") ? undefined : strategy.id,
        name: strategy.name,
        offsetDays: strategy.offsetDays,
        channel: strategy.channel,
        templateName: strategy.templateName,
        active: strategy.active,
        requireHumanApproval: strategy.requireHumanApproval,
      });
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No se guardó la estrategia.",
      );
      return false;
    } finally {
      setBusyId(undefined);
    }
  }
  return (<>
    <section className="panel advanced-panel">
      <div className="advanced-heading">
        <div>
          <span className="eyebrow">ESTRATEGIAS</span>
          <h2>Secuencia de cobranza</h2>
        </div>
        <Workflow size={22} />
      </div>
      <div className="strategy-timeline">
        {strategies.map((strategy) => (
          <article
            key={strategy.id}
            className={!strategy.active ? "disabled" : ""}
          >
            <span className="strategy-day">
              {strategy.offsetDays < 0
                ? strategy.offsetDays
                : `+${strategy.offsetDays}`}{" "}
              días
            </span>
            <div>
              <strong>{strategy.name}</strong>
              <span>{collectionChannelLabel(strategy.channel)}</span>
            </div>
            <label className="toggle">
              <input
                  type="checkbox"
                  aria-label={`Activar ${strategy.name}`}
                  checked={strategy.active}
                  disabled={busyId === strategy.id}
                  onChange={() => {
                    const next = { ...strategy, active: !strategy.active };
                    if (runtime === "supabase") {
                      void persist(next);
                    } else {
                      setLocalStrategies(
                        localStrategies.map((item) =>
                        item.id === strategy.id
                          ? next
                          : item,
                        ),
                      );
                    }
                  }}
              />
              <span />
            </label>
            <button
              className="icon-button"
              aria-label={`Editar ${strategy.name}`}
              onClick={() => setEditing(strategy)}
            >
              <Pencil size={15} />
            </button>
          </article>
        ))}
      </div>
      {editing !== undefined && (
        <RuleEditor
          messageTemplates={messageTemplates}
          initial={editing ?? undefined}
          busy={Boolean(busyId)}
          onCancel={() => setEditing(undefined)}
          onSave={(strategy) => {
            if (runtime === "supabase") {
              void persist(strategy).then((saved) => {
                if (saved) setEditing(undefined);
              });
            } else {
              const exists = localStrategies.some(
                (item) => item.id === strategy.id,
              );
              setLocalStrategies(
                exists
                  ? localStrategies.map((item) =>
                      item.id === strategy.id ? strategy : item,
                    )
                  : [...localStrategies, strategy],
              );
              setEditing(undefined);
            }
          }}
        />
      )}
      <button
        className="outline-action"
        disabled={Boolean(busyId)}
        onClick={() => setEditing(null)}
      >
        <Plus size={16} /> Añadir paso
      </button>
      {error && <div className="import-result warning">{error}</div>}
      <div className="automation-safety">
        <ShieldCheck size={18} />
        <div>
          <strong>Controles responsables activos</strong>
          <span>
            Horarios silenciosos, exclusión por consentimiento y pausa al
            recibir respuesta.
          </span>
        </div>
      </div>
    </section>
    {runtime === "supabase" && <LocalDraftNotice>El constructor visual y su
      gobierno son borradores locales; solo la secuencia superior se publica.</LocalDraftNotice>}
    <VisualWorkflowBuilder />
    <AutomationGovernanceCenter />
  </>); }
