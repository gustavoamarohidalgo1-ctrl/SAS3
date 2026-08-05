import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  Filter,
  ListChecks,
  Scale,
} from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroPortfolio,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { usePersistentObject } from "../../shared/hooks/usePersistentObject";
import { formatMoney } from "../../shared/lib/formatters";
import { daysFromDue, outstanding } from "../../domain/portfolio";

type QueueKind = "invoice" | "promise" | "dispute" | "task";
interface QueueItem {
  id: string;
  kind: QueueKind;
  severity: "critical" | "warning" | "normal";
  title: string;
  detail: string;
  date?: string;
  amount?: number;
}

const kindLabels: Record<QueueKind | "all", string> = {
  all: "Todo",
  invoice: "Facturas",
  promise: "Promesas",
  dispute: "Disputas",
  task: "Tareas",
};

export function OperationalPlanningCenter() {
  const { clients, invoices, promises } = useCobraClaroPortfolio();
  const { collectionTasks, invoiceDisputes, teamMembers } = useCobraClaroOperations();
  const { today, currency } = useCobraClaroSession();
  const [filter, setFilter] = useState<QueueKind | "all">("all");
  const [dismissed, setDismissed] = usePersistentList<string>("cobraclaro:unified-queue-completed", []);
  const [assignments, setAssignments] = usePersistentObject<Record<string, string>>(
    "cobraclaro:unified-queue-assignments", {},
  );

  const queue = useMemo<QueueItem[]>(() => {
    const clientName = (clientId?: string) =>
      clients.find((client) => client.id === clientId)?.name ?? "Cliente";
    const invoiceItems = invoices.filter((invoice) =>
      !["paid", "cancelled"].includes(invoice.status) &&
      daysFromDue(invoice.dueAt, today) >= 0)
      .map((invoice): QueueItem => {
        const delay = daysFromDue(invoice.dueAt, today);
        return { id: `invoice:${invoice.id}`, kind: "invoice",
          severity: delay > 30 ? "critical" : delay > 0 ? "warning" : "normal",
          title: `${clientName(invoice.clientId)} · ${invoice.number}`,
          detail: delay > 0 ? `${delay} días de atraso` : "Vence hoy",
          date: invoice.dueAt, amount: outstanding(invoice) };
      });
    const promiseItems = promises.filter((promise) =>
      promise.status === "broken" || promise.promisedFor <= today)
      .map((promise): QueueItem => ({ id: `promise:${promise.id}`, kind: "promise",
        severity: promise.status === "broken" ? "critical" : "warning",
        title: `Promesa ${promise.status === "broken" ? "incumplida" : "por confirmar"}`,
        detail: invoices.find((invoice) => invoice.id === promise.invoiceId)?.number ?? "Factura",
        date: promise.promisedFor, amount: promise.promisedAmount }));
    const disputeItems = invoiceDisputes.filter((item) => item.status !== "resolved")
      .map((item): QueueItem => ({ id: `dispute:${item.id}`, kind: "dispute",
        severity: item.dueAt && item.dueAt < today ? "critical" : "warning",
        title: `Disputa ${item.category ?? "operativa"}`,
        detail: item.reason, date: item.dueAt }));
    const taskItems = collectionTasks.filter((item) => !item.completedAt)
      .map((item): QueueItem => ({ id: `task:${item.id}`, kind: "task",
        severity: item.priority === "high" ? "critical" : item.priority === "medium" ? "warning" : "normal",
        title: item.title, detail: item.dueAt ? `Vence ${item.dueAt.slice(0, 10)}` : "Sin fecha límite",
        date: item.dueAt?.slice(0, 10) }));
    const rank = { critical: 0, warning: 1, normal: 2 };
    return [...invoiceItems, ...promiseItems, ...disputeItems, ...taskItems]
      .sort((left, right) => rank[left.severity] - rank[right.severity] ||
        (left.date ?? "9999").localeCompare(right.date ?? "9999"));
  }, [clients, collectionTasks, invoiceDisputes, invoices, promises, today]);

  const visible = queue.filter((item) => !dismissed.includes(item.id) &&
    (filter === "all" || item.kind === filter));
  const dates = [...new Set(queue.map((item) => item.date).filter((date): date is string => Boolean(date)))]
    .sort().slice(0, 8);
  const critical = queue.filter((item) => item.severity === "critical" && !dismissed.includes(item.id)).length;

  return (
    <section className="advanced-suite operational-planning-center">
      <header className="suite-heading">
        <div><span className="eyebrow">BANDEJA OPERATIVA UNIFICADA</span>
          <h2>Un solo lugar para decidir el día</h2>
          <p>Combina vencimientos, promesas, disputas y tareas con prioridad explicable.</p></div>
        <ListChecks />
      </header>
      <div className="unified-queue-summary">
        <span><AlertTriangle /><strong>{critical}</strong><small>críticos</small></span>
        <span><ListChecks /><strong>{visible.length}</strong><small>pendientes</small></span>
        <span><CheckCircle2 /><strong>{dismissed.length}</strong><small>resueltos</small></span>
        <span><CircleDollarSign /><strong>{formatMoney(visible.reduce((sum, item) => sum + (item.amount ?? 0), 0), currency)}</strong><small>en seguimiento</small></span>
      </div>
      <div className="operational-planning-grid">
        <article className="panel unified-work-queue">
          <div className="queue-filter-row"><Filter size={15} />
            {(Object.keys(kindLabels) as Array<QueueKind | "all">).map((kind) => (
              <button key={kind} className={filter === kind ? "active" : ""}
                aria-pressed={filter === kind} onClick={() => setFilter(kind)}>{kindLabels[kind]}</button>
            ))}
          </div>
          <div className="queue-items">
            {visible.slice(0, 12).map((item) => (
              <article className={item.severity} key={item.id}>
                <span className="queue-kind-icon">{item.kind === "dispute" ? <Scale /> :
                  item.kind === "invoice" ? <CircleDollarSign /> : item.kind === "promise" ? <CalendarDays /> : <ListChecks />}</span>
                <div><strong>{item.title}</strong><small>{item.detail}</small></div>
                {teamMembers.length > 0 && <select aria-label={`Responsable de ${item.title}`}
                  value={assignments[item.id] ?? ""}
                  onChange={(event) => setAssignments({ ...assignments, [item.id]: event.target.value })}>
                  <option value="">Asignar</option>{teamMembers.map((member) =>
                    <option value={member.id} key={member.id}>{member.name}</option>)}
                </select>}
                <button aria-label={`Marcar resuelto ${item.title}`}
                  onClick={() => setDismissed([...dismissed, item.id])}><CheckCircle2 /></button>
              </article>
            ))}
            {!visible.length && <div className="advanced-empty"><CheckCircle2 />
              <strong>Este filtro está al día</strong><span>No quedan elementos pendientes.</span></div>}
          </div>
        </article>
        <article className="panel financial-calendar">
          <header><div><span className="eyebrow">PRÓXIMOS HITOS</span><h3>Calendario financiero</h3></div><CalendarDays /></header>
          <div>{dates.map((date) => {
            const items = queue.filter((item) => item.date === date);
            return <section key={date}><time dateTime={date}>{new Intl.DateTimeFormat("es-PE", {
              weekday: "short", day: "2-digit", month: "short", timeZone: "UTC",
            }).format(new Date(`${date}T12:00:00Z`))}</time><div>{items.slice(0, 3).map((item) =>
              <span className={item.severity} key={item.id}>{item.title}<small>{item.detail}</small></span>)}</div></section>;
          })}</div>
          {!dates.length && <p>Sin hitos financieros próximos.</p>}
        </article>
      </div>
    </section>
  );
}
