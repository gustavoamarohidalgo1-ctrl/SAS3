import { useState } from "react";
import {
  ArrowUpRight,
  Building2,
  ChevronDown,
  CircleDollarSign,
  ShieldCheck,
} from "lucide-react";
import type { CreditEvaluationDecision } from "../../../domain/contracts/WorkspaceGateway";
import { addAmounts, subtractAmounts } from "../../../domain/money";
import {
  evaluateCredit,
  outstanding,
  riskForClient,
} from "../../../domain/portfolio";
import {
  currencyInputStep,
  formatMoney,
} from "../../../shared/lib/formatters";
import type {
  Client,
  CreditEvaluation,
  Invoice,
} from "../../../domain/models";

export function CreditCheck({
  clients,
  invoices,
  today,
  onEvaluation,
}: {
  clients: Client[];
  invoices: Invoice[];
  today: string;
  onEvaluation: (
    evaluation: Omit<CreditEvaluation, "id" | "createdAt">,
  ) => Promise<CreditEvaluationDecision>;
}) {
  const [selectedId, setSelectedId] = useState(clients[2]?.id ?? clients[0]?.id ?? "");
  const [requestedAmount, setRequestedAmount] = useState("2500");
  const [lastDecision, setLastDecision] =
    useState<CreditEvaluationDecision>();
  const client = clients.find((item) => item.id === selectedId) ?? clients[0];
  if (!client) {
    return (
      <section className="credit-card credit-card-empty" role="status">
        <ShieldCheck size={32} />
        <h2>Registra tu primer cliente</h2>
        <p>
          El control preventivo estará disponible cuando exista una línea de
          crédito que evaluar.
        </p>
      </section>
    );
  }
  const openInvoices = invoices.filter(
    (invoice) =>
      invoice.clientId === client.id &&
      ["pending", "promised"].includes(invoice.status),
  );
  const used = addAmounts(
    openInvoices.map((invoice) => outstanding(invoice)),
    client.creditCurrency,
  );
  const available = subtractAmounts(
    client.creditLimit,
    used,
    client.creditCurrency,
  );
  const risk = riskForClient(client, invoices, today);

  return (
    <section className="credit-card">
      <div className="credit-top">
        <div>
          <span className="eyebrow light">CONTROL PREVENTIVO</span>
          <h2>¿Le puedo vender?</h2>
          <p>Consulta antes de aprobar un nuevo pedido.</p>
        </div>
        <div className="shield">
          <ShieldCheck size={25} />
        </div>
      </div>
      <label className="credit-select">
        Cliente
        <div>
          <Building2 size={18} />
          <select
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
          >
            {clients.map((item) => (
              <option value={item.id} key={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <ChevronDown size={16} />
        </div>
      </label>
      <label className="credit-select">
        Importe del nuevo pedido
        <div>
          <CircleDollarSign size={18} />
          <input
            className="credit-amount-input"
            min="1"
            step={currencyInputStep(client.creditCurrency)}
            type="number"
            value={requestedAmount}
            onChange={(event) => setRequestedAmount(event.target.value)}
            aria-label="Importe solicitado"
          />
        </div>
      </label>
      <div className={`risk-result ${risk}`}>
        <div className="risk-heading">
          <span className="risk-light" />
          <div>
            <strong>
              {risk === "healthy"
                ? "Crédito disponible"
                : risk === "watch"
                  ? "Revisar antes de vender"
                  : "No ampliar crédito"}
            </strong>
            <small>
              {risk === "healthy"
                ? "Sin atrasos relevantes"
                : risk === "watch"
                  ? "Tiene pagos vencidos"
                  : "Tiene deuda crítica de +30 días"}
            </small>
          </div>
        </div>
        <div className="credit-numbers">
          <div>
            <span>Límite</span>
            <strong>
              {formatMoney(client.creditLimit, client.creditCurrency)}
            </strong>
          </div>
          <div>
            <span>Utilizado</span>
            <strong>{formatMoney(used, client.creditCurrency)}</strong>
          </div>
          <div>
            <span>Disponible</span>
            <strong>
              {formatMoney(Math.max(0, available), client.creditCurrency)}
            </strong>
          </div>
        </div>
      </div>
      <button
        className="credit-action"
        onClick={async () => {
          const evaluation = evaluateCredit(
            client,
            invoices,
            Number(requestedAmount),
            today,
          );
          setLastDecision(await onEvaluation(evaluation));
        }}
      >
        Registrar evaluación <ArrowUpRight size={17} />
      </button>
      {lastDecision && (
        <div className={`decision-feedback ${lastDecision.decision}`}>
          <strong>
            {lastDecision.decision === "approved"
              ? "Pedido aprobado"
              : lastDecision.decision === "review"
                ? "Requiere aprobación"
                : "Pedido rechazado"}
          </strong>
          <span>{lastDecision.rationale}</span>
        </div>
      )}
    </section>
  );
}
