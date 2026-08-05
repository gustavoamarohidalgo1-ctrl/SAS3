import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroPortfolio,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { buildLocalCollectionTasks } from "./localOperations";
import { DisputesPanel } from "./DisputesPanel";
import { TaskAgendaToolbar } from "./TaskAgendaToolbar";
import { FinanceControlCenter } from "./FinanceControlCenter";
import { CollectionCommandCenter } from "./CollectionCommandCenter";
import { OperationalPlanningCenter } from "./OperationalPlanningCenter";
import { FinancialIntegrityCenter } from "./FinancialIntegrityCenter";
import { FinancialOperationsConsole } from "./FinancialOperationsConsole";
import { OperationalImprovementCenter } from "./OperationalImprovementCenter";
import { LocalDraftNotice } from "../../shared/components/LocalDraftNotice";

export function OperationsView() {
  const { clients, invoices, promises } = useCobraClaroPortfolio();
  const { today, runtime } = useCobraClaroSession();
  const { collectionTasks, completeCollectionTask, operationsWindow } =
    useCobraClaroOperations();
  const [busyId, setBusyId] = useState<string>();
  const [error, setError] = useState<string>();
  const [taskSearch, setTaskSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [completed, setCompleted] = usePersistentList<string>(
    "cobraclaro-completed-tasks",
    [],
  );
  const localTasks = useMemo(
    () => buildLocalCollectionTasks(invoices, promises, today, completed),
    [completed, invoices, promises, today],
  );
  const tasks =
    runtime === "supabase"
      ? collectionTasks.map((task) => ({
          id: task.id,
          invoiceId: task.invoiceId,
          priority:
            task.priority === "high"
              ? "Alta"
              : task.priority === "medium"
                ? "Media"
                : "Baja",
          action: task.title,
          detail: task.dueAt
            ? `Vence ${task.dueAt.slice(0, 10)}`
            : "Sin fecha límite",
        }))
      : localTasks;
  const visibleTasks = tasks.filter((task) => {
    const invoice = invoices.find((item) => item.id === task.invoiceId);
    const client = clients.find((item) => item.id === invoice?.clientId);
    const text = `${task.action} ${task.detail} ${client?.name ?? ""}`.toLowerCase();
    return text.includes(taskSearch.toLowerCase()) &&
      (priorityFilter === "all" || task.priority.toLowerCase() === priorityFilter);
  });

  async function execute(id: string, action: () => Promise<void>) {
    setBusyId(id);
    setError(undefined);
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "La operación no se completó.",
      );
    } finally {
      setBusyId(undefined);
    }
  }

  return (
    <>
    {runtime === "supabase" && <LocalDraftNotice>
      La planificación, el tablero colaborativo y las reglas auxiliares de esta
      sección permanecen en este dispositivo; las tareas y disputas indicadas
      como autoritativas sí provienen del servidor.
    </LocalDraftNotice>}
    <OperationalPlanningCenter />
    <OperationalImprovementCenter />
    <div className="advanced-grid operations-grid">
      <section className="panel advanced-panel">
        <div className="advanced-heading">
          <div>
            <span className="eyebrow">AGENDA OPERATIVA</span>
            <h2>
              {runtime === "supabase"
                ? operationsWindow.pendingTaskCount
                : tasks.length}{" "}
              acciones pendientes
            </h2>
          </div>
          <span className="live-pill">Actualizado ahora</span>
        </div>
        {operationsWindow.tasksTruncated && (
          <p className="table-window-note">
            Mostrando las primeras 200 tareas por vencimiento.
          </p>
        )}
        <TaskAgendaToolbar search={taskSearch} priority={priorityFilter}
          onSearch={setTaskSearch} onPriority={setPriorityFilter} />
        <div className="task-list">
          {visibleTasks.map((task) => {
            const invoice = invoices.find((item) => item.id === task.invoiceId);
            const client = clients.find(
              (item) => item.id === invoice?.clientId,
            );
            return (
              <article className="task-item" key={task.id}>
                <span className={`task-priority ${task.priority.toLowerCase()}`}>
                  {task.priority}
                </span>
                <div>
                  <strong>{task.action}</strong>
                  <span>
                    {client?.name ?? "Tarea operativa"} · {task.detail}
                  </span>
                </div>
                <button
                  aria-label="Completar tarea"
                  disabled={busyId === task.id}
                  onClick={() => {
                    if (runtime === "supabase") {
                      void execute(task.id, () =>
                        completeCollectionTask(task.id),
                      );
                    } else {
                      setCompleted([...completed, task.id]);
                    }
                  }}
                >
                  <Check size={17} />
                </button>
              </article>
            );
          })}
          {!visibleTasks.length && (
            <div className="advanced-empty">
              <Check size={28} />
              <strong>Todo al día</strong>
              <span>No quedan gestiones prioritarias.</span>
            </div>
          )}
        </div>
        {error && <div className="import-result warning">{error}</div>}
      </section>
      <DisputesPanel />
    </div>
    <FinanceControlCenter />
    <FinancialIntegrityCenter />
    <FinancialOperationsConsole />
    <CollectionCommandCenter />
    </>
  );
}
