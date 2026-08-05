import { useMemo, useState } from "react";
import { Bot, Clock4, LayoutDashboard, MessageSquareText, UsersRound } from "lucide-react";
import {
  useCobraClaroOperations, useCobraClaroPortfolio, useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import { usePersistentList } from "../../shared/hooks/usePersistentList";
import { usePersistentObject } from "../../shared/hooks/usePersistentObject";
import { formatMoney } from "../../shared/lib/formatters";
import { assignPortfolio } from "../../domain/advanced-operations";

type Lane = "pending" | "contacted" | "promise" | "dispute" | "recovered";
interface BoardCard { id: string; clientId: string; invoiceId: string; title: string; lane: Lane; dueAt: string; }
interface TeamComment { id: string; entityId: string; author: string; text: string; createdAt: string; }
const laneLabels: Record<Lane, string> = {
  pending: "Pendiente", contacted: "Contactado", promise: "Promesa",
  dispute: "Disputa", recovered: "Recuperado",
};
const playbooks = [
  { id: "critical", name: "Riesgo crítico", steps: "Validar disputa · llamar · acordar plan · seguimiento 48 h" },
  { id: "early", name: "Preventivo", steps: "Recordatorio · confirmar recepción · ofrecer enlace de pago" },
  { id: "broken", name: "Promesa incumplida", steps: "Contactar hoy · documentar causa · renegociar una vez" },
];

export function CollectionCommandCenter() {
  const { clients, invoices, promises } = useCobraClaroPortfolio();
  const { collectionTasks, invoiceDisputes, teamMembers } = useCobraClaroOperations();
  const { today, user, currency } = useCobraClaroSession();
  const generated = useMemo<BoardCard[]>(() => invoices
    .filter((invoice) => !["paid", "cancelled"].includes(invoice.status)).slice(0, 20)
    .map((invoice) => ({ id: `board:${invoice.id}`, clientId: invoice.clientId,
      invoiceId: invoice.id, title: invoice.number, dueAt: invoice.dueAt,
      lane: invoiceDisputes.some((item) => item.invoiceId === invoice.id && item.status !== "resolved")
        ? "dispute" : promises.some((item) => item.invoiceId === invoice.id && item.status === "active")
          ? "promise" : "pending" })), [invoiceDisputes, invoices, promises]);
  const [moves, setMoves] = usePersistentObject<Record<string, Lane>>("cobraclaro:collection-board", {});
  const cards = generated.map((card) => ({ ...card, lane: moves[card.id] ?? card.lane }));
  const [comments, setComments] = usePersistentList<TeamComment>("cobraclaro:team-comments", []);
  const [comment, setComment] = useState("");
  const [playbook, setPlaybook] = useState(playbooks[0].id);
  const assignments = assignPortfolio(clients, teamMembers);
  const overdueSla = cards.filter((card) => card.dueAt < today && card.lane !== "recovered").length;
  const completed = cards.filter((card) => card.lane === "recovered");
  const recovered = completed.reduce((sum, card) => sum +
    (invoices.find((invoice) => invoice.id === card.invoiceId)?.outstandingAmount ?? 0), 0);
  const move = (card: BoardCard, direction: -1 | 1) => {
    const lanes = Object.keys(laneLabels) as Lane[];
    const next = lanes[Math.max(0, Math.min(lanes.length - 1, lanes.indexOf(card.lane) + direction))];
    setMoves({ ...moves, [card.id]: next });
  };

  return <section className="advanced-suite collection-command-center">
    <header className="suite-heading"><div><span className="eyebrow">CENTRO DE COBRANZA</span>
      <h2>Trabajo coordinado de principio a fin</h2><p>Prioridad, SLA, playbooks y colaboración en una sola superficie.</p></div><LayoutDashboard /></header>
    <div className="collection-stats"><span><Clock4 /><b>{overdueSla}</b> fuera de SLA</span>
      <span><UsersRound /><b>{assignments.length}</b> asignaciones balanceadas</span>
      <span><Bot /><b>{collectionTasks.length}</b> tareas autoritativas</span>
      <span><b>{formatMoney(recovered, currency)}</b> marcado recuperado hoy</span></div>
    <div className="collection-board" aria-label="Tablero de cobranza">{(Object.keys(laneLabels) as Lane[]).map((lane) => <section key={lane}>
      <header><strong>{laneLabels[lane]}</strong><span>{cards.filter((card) => card.lane === lane).length}</span></header>
      {cards.filter((card) => card.lane === lane).map((card) => {
        const client = clients.find((item) => item.id === card.clientId);
        return <article key={card.id}><strong>{client?.name ?? "Cliente"}</strong><span>{card.title}</span><small>Vence {card.dueAt}</small>
          <footer><button aria-label={`Mover ${card.title} atrás`} disabled={lane === "pending"} onClick={() => move(card, -1)}>←</button>
            <button aria-label={`Mover ${card.title} adelante`} disabled={lane === "recovered"} onClick={() => move(card, 1)}>→</button></footer></article>;
      })}</section>)}</div>
    <div className="suite-grid compact-suite-grid">
      <article className="panel suite-card"><h3><Bot /> Playbook activo</h3>
        <select value={playbook} onChange={(event) => setPlaybook(event.target.value)}>
          {playbooks.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
        <p>{playbooks.find((item) => item.id === playbook)?.steps}</p>
        <button onClick={() => window.dispatchEvent(new CustomEvent("cobraclaro:start-tour"))}>Recorrer proceso</button>
      </article>
      <article className="panel suite-card"><h3><UsersRound /> Asignación sugerida</h3>
        {assignments.slice(0, 6).map(({ client, member }) => <span className="assignment-row" key={client.id}>
          <b>{client.name}</b><small>{member.name}</small></span>)}
        {!assignments.length && <p>Agrega cobradores o vendedores para distribuir la cartera.</p>}
      </article>
      <article className="panel suite-card"><h3><MessageSquareText /> Colaboración</h3>
        <div className="presence-row"><i />Sesión actual: {user?.name ?? "Operador"} · la presencia multiusuario requiere Realtime</div>
        <textarea value={comment} onChange={(event) => setComment(event.target.value)} placeholder="@menciona a alguien y deja contexto…" />
        <button disabled={!comment.trim()} onClick={() => { setComments([...comments, { id: crypto.randomUUID(), entityId: "portfolio",
          author: user?.name ?? "Equipo", text: comment, createdAt: new Date().toISOString() }]); setComment(""); }}>Comentar</button>
        {comments.slice(-3).reverse().map((item) => <blockquote key={item.id}><b>{item.author}</b>{item.text}</blockquote>)}
      </article>
      <article className="panel suite-card"><h3><Clock4 /> Mi día</h3>
        <progress max={Math.max(1, cards.length)} value={completed.length} />
        <strong>{completed.length}/{cards.length} cuentas cerradas</strong>
        <p>{overdueSla ? `${overdueSla} casos requieren escalamiento hoy.` : "No hay SLA vencidos."}</p>
      </article>
    </div>
  </section>;
}
