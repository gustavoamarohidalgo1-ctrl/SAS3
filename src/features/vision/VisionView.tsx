import { useMemo, useState } from "react";
import {
  ArrowRight,
  Building2,
  Check,
  CircleDollarSign,
  CreditCard,
  Globe2,
  Landmark,
  Save,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingDown,
  Users,
  WalletCards,
} from "lucide-react";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";

interface VisionMetrics {
  companies: number;
  managedPortfolio: number;
  collectionReduction: number;
  monthlyRevenue: number;
  countries: number;
}

interface Milestone {
  year: number;
  title: string;
  objective: string;
  completed: boolean;
}

const METRICS_KEY = "cobraclaro-vision-metrics-v1";
const MILESTONES_KEY = "cobraclaro-vision-milestones-v1";

const targets = {
  companies: 2_000,
  managedPortfolio: 1_000_000_000,
  collectionReduction: 20,
  monthlyRevenue: 500_000,
  countries: 5,
};

const defaultMetrics: VisionMetrics = {
  companies: 1,
  managedPortfolio: 63_790,
  collectionReduction: 0,
  monthlyRevenue: 0,
  countries: 1,
};

const defaultMilestones: Milestone[] = [
  {
    year: 2027,
    title: "Validación en Perú",
    objective: "Conseguir entre 10 y 30 distribuidores activos y validar disposición de pago.",
    completed: false,
  },
  {
    year: 2028,
    title: "Producto repetible",
    objective: "Alcanzar 200 empresas y demostrar una reducción verificable de morosidad.",
    completed: false,
  },
  {
    year: 2029,
    title: "Expansión regional",
    objective: "Superar 700 clientes e iniciar operaciones fuera de Perú.",
    completed: false,
  },
  {
    year: 2030,
    title: "Ecosistema financiero",
    objective: "Integrar bancos, sistemas contables y socios financieros autorizados.",
    completed: false,
  },
  {
    year: 2031,
    title: "Plataforma latinoamericana",
    objective: "Llegar a 2,000 empresas en Perú, Colombia, Ecuador, Chile y México.",
    completed: false,
  },
];

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const integer = new Intl.NumberFormat("es-PE");
const compactCurrency = new Intl.NumberFormat("es-PE", {
  style: "currency",
  currency: "PEN",
  notation: "compact",
  maximumFractionDigits: 1,
});

function ProgressMetric({
  icon: Icon,
  label,
  current,
  target,
  format = "number",
}: {
  icon: typeof Building2;
  label: string;
  current: number;
  target: number;
  format?: "number" | "currency" | "percent";
}) {
  const progress = Math.min(100, (current / target) * 100);
  const render = (value: number) => {
    if (format === "currency") return compactCurrency.format(value);
    if (format === "percent") return `${value}%`;
    return integer.format(value);
  };
  return (
    <article className="vision-metric">
      <div className="vision-metric-icon">
        <Icon size={20} />
      </div>
      <div className="vision-metric-copy">
        <span>{label}</span>
        <strong>
          {render(current)} <small>/ {render(target)}</small>
        </strong>
      </div>
      <span className="vision-percent">{progress.toFixed(progress < 1 ? 2 : 0)}%</span>
      <progress
        className="vision-progress"
        aria-label={`Progreso de ${label}`}
        max={Math.max(1, target)}
        value={Math.min(Math.max(0, current), Math.max(1, target))}
      />
    </article>
  );
}

export function VisionView() {
  const persistenceScope = usePersistenceScope();
  const metricsKey = scopedStorageKey(METRICS_KEY, persistenceScope);
  const milestonesKey = scopedStorageKey(MILESTONES_KEY, persistenceScope);
  const [metrics, setMetrics] = useState<VisionMetrics>(() =>
    readLocal(metricsKey, defaultMetrics),
  );
  const [draft, setDraft] = useState(metrics);
  const [milestones, setMilestones] = useState<Milestone[]>(() =>
    readLocal(milestonesKey, defaultMilestones),
  );
  const [saved, setSaved] = useState(false);

  const annualRevenue = metrics.monthlyRevenue * 12;
  const milestoneProgress = useMemo(
    () => milestones.filter((item) => item.completed).length,
    [milestones],
  );

  function saveMetrics() {
    setMetrics(draft);
    try { localStorage.setItem(metricsKey, JSON.stringify(draft)); } catch { /* opcional */ }
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  }

  function toggleMilestone(year: number) {
    const next = milestones.map((item) =>
      item.year === year ? { ...item, completed: !item.completed } : item,
    );
    setMilestones(next);
    try { localStorage.setItem(milestonesKey, JSON.stringify(next)); } catch { /* opcional */ }
  }

  return (
    <div className="vision-page">
      <section className="vision-hero">
        <div className="vision-hero-copy">
          <span className="vision-kicker">
            <Target size={15} /> META OFICIAL · 2031
          </span>
          <h2>Convertir CobraClaro en la plataforma líder de crédito y cobranza B2B para las Pymes de Latinoamérica.</h2>
          <p>
            Ayudaremos a las empresas a vender con mayor seguridad, recuperar
            su dinero más rápido y acceder a mejores oportunidades financieras
            mediante información autorizada y responsable.
          </p>
          <div className="vision-impact">
            <span><Users size={17} /> 2,000 empresas</span>
            <span><WalletCards size={17} /> S/1,000 millones gestionados</span>
            <span><TrendingDown size={17} /> 20% menos tiempo de cobro</span>
          </div>
        </div>
        <div className="vision-north-star">
          <Sparkles size={22} />
          <span>Estrella guía</span>
          <strong>Dinero recuperado más rápido</strong>
          <p>La métrica que conecta valor para el cliente, impacto y crecimiento.</p>
        </div>
      </section>

      <section className="vision-section">
        <div className="vision-section-heading">
          <div>
            <span className="eyebrow">TABLERO DE PROGRESO</span>
            <h3>Distancia hacia la meta</h3>
          </div>
          <span className="vision-arr">
            ARR actual: {compactCurrency.format(annualRevenue)} / S/6 M
          </span>
        </div>
        <div className="vision-metrics-grid">
          <ProgressMetric icon={Building2} label="Empresas suscritas" current={metrics.companies} target={targets.companies} />
          <ProgressMetric icon={WalletCards} label="Cartera anual gestionada" current={metrics.managedPortfolio} target={targets.managedPortfolio} format="currency" />
          <ProgressMetric icon={TrendingDown} label="Reducción del tiempo de cobro" current={metrics.collectionReduction} target={targets.collectionReduction} format="percent" />
          <ProgressMetric icon={CircleDollarSign} label="Ingresos recurrentes mensuales" current={metrics.monthlyRevenue} target={targets.monthlyRevenue} format="currency" />
          <ProgressMetric icon={Globe2} label="Países con clientes activos" current={metrics.countries} target={targets.countries} />
        </div>
      </section>

      <div className="vision-two-column">
        <section className="vision-section">
          <div className="vision-section-heading">
            <div>
              <span className="eyebrow">HOJA DE RUTA</span>
              <h3>{milestoneProgress} de 5 hitos alcanzados</h3>
            </div>
          </div>
          <div className="vision-roadmap">
            {milestones.map((milestone) => (
              <button
                className={milestone.completed ? "completed" : ""}
                key={milestone.year}
                onClick={() => toggleMilestone(milestone.year)}
              >
                <span className="roadmap-year">{milestone.year}</span>
                <span className="roadmap-marker">
                  {milestone.completed ? <Check size={15} /> : null}
                </span>
                <span className="roadmap-copy">
                  <strong>{milestone.title}</strong>
                  <small>{milestone.objective}</small>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="vision-section">
          <div className="vision-section-heading">
            <div>
              <span className="eyebrow">ACTUALIZACIÓN MANUAL</span>
              <h3>Registrar avance</h3>
            </div>
          </div>
          <div className="vision-form">
            <label>Empresas suscritas<input type="number" min="0" value={draft.companies} onChange={(event) => setDraft({ ...draft, companies: Number(event.target.value) })} /></label>
            <label>Cartera anual gestionada (S/)<input type="number" min="0" value={draft.managedPortfolio} onChange={(event) => setDraft({ ...draft, managedPortfolio: Number(event.target.value) })} /></label>
            <label>Reducción de días de cobro (%)<input type="number" min="0" max="100" value={draft.collectionReduction} onChange={(event) => setDraft({ ...draft, collectionReduction: Number(event.target.value) })} /></label>
            <label>Ingresos mensuales (S/)<input type="number" min="0" value={draft.monthlyRevenue} onChange={(event) => setDraft({ ...draft, monthlyRevenue: Number(event.target.value) })} /></label>
            <label>Países activos<input type="number" min="0" max="20" value={draft.countries} onChange={(event) => setDraft({ ...draft, countries: Number(event.target.value) })} /></label>
          </div>
          <button className="vision-save" onClick={saveMetrics}>
            {saved ? <Check size={17} /> : <Save size={17} />}
            {saved ? "Avance guardado" : "Guardar avance"}
          </button>
          <p className="vision-form-note">
            En producción estos valores se calcularán desde suscripciones,
            facturas y métricas agregadas verificables.
          </p>
        </section>
      </div>

      <section className="vision-section">
        <div className="vision-section-heading">
          <div>
            <span className="eyebrow">EVOLUCIÓN DEL PRODUCTO</span>
            <h3>Del control operativo al acceso financiero</h3>
          </div>
        </div>
        <div className="product-evolution">
          {[
            [CreditCard, "Control de facturas", "Visibilidad"],
            [Sparkles, "Cobranza automática", "Eficiencia"],
            [ShieldCheck, "Crédito preventivo", "Protección"],
            [WalletCards, "Pagos y conciliación", "Liquidez"],
            [Landmark, "Financiamiento aliado", "Crecimiento"],
          ].map(([Icon, title, outcome], index) => {
            const StepIcon = Icon as typeof CreditCard;
            return (
              <div key={title as string}>
                <span className="evolution-icon"><StepIcon size={19} /></span>
                <strong>{title as string}</strong>
                <small>{outcome as string}</small>
                {index < 4 && <ArrowRight className="evolution-arrow" size={16} />}
              </div>
            );
          })}
        </div>
      </section>

      <section className="vision-questions">
        <span className="eyebrow light">PROMESA CENTRAL</span>
        <h3>CobraClaro debe responder mejor que cualquier alternativa:</h3>
        <div>
          <blockquote>¿A quién puedo venderle a crédito?</blockquote>
          <blockquote>¿Cuándo voy a recuperar mi dinero?</blockquote>
          <blockquote>¿Qué debo hacer hoy para proteger mi negocio?</blockquote>
        </div>
      </section>
    </div>
  );
}
