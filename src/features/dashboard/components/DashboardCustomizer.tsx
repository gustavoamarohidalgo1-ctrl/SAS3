import { ArrowDown, ArrowUp, BriefcaseBusiness, GripVertical, ListChecks, SlidersHorizontal } from "lucide-react";
import {
  defaultDashboardPreferences,
  type DashboardPreferences,
  type DashboardSection,
} from "../dashboardPreferences";

export function DashboardCustomizer({
  value,
  onChange,
}: {
  value: DashboardPreferences;
  onChange: (value: DashboardPreferences) => void;
}) {
  const options: Array<["briefing" | "weekly" | "analysis" | "focus" | "invoices" | "compact", string]> = [
    ["briefing", "Resumen diario y pronóstico"],
    ["weekly", "Resultado semanal"],
    ["analysis", "Análisis de cartera"],
    ["focus", "Foco de cobranza"],
    ["invoices", "Facturas recientes"],
    ["compact", "Modo compacto"],
  ];
  const labels: Record<DashboardSection, string> = {
    metrics: "Indicadores clave",
    briefing: "Resumen diario",
    priority: "Prioridad del día",
    weekly: "Resultado semanal",
    analysis: "Análisis de cartera",
    focus: "Foco de cobranza",
    invoices: "Facturas recientes",
  };
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= value.sectionOrder.length) return;
    const sectionOrder = [...value.sectionOrder];
    [sectionOrder[index], sectionOrder[target]] = [sectionOrder[target], sectionOrder[index]];
    onChange({ ...value, sectionOrder });
  };
  const moveTo = (section: DashboardSection, target: DashboardSection) => {
    if (section === target) return;
    const sectionOrder = value.sectionOrder.filter((item) => item !== section);
    sectionOrder.splice(sectionOrder.indexOf(target), 0, section);
    onChange({ ...value, sectionOrder });
  };
  const applyMode = (mode: DashboardPreferences["mode"]) => onChange(mode === "executive"
    ? { ...value, mode, compact: false, metricColumns: 4, showComparisons: true,
      sectionOrder: ["briefing", "metrics", "priority", "weekly", "analysis", "focus", "invoices"] }
    : { ...value, mode, compact: true, metricColumns: 3, showComparisons: false,
      sectionOrder: ["priority", "focus", "invoices", "metrics", "briefing", "analysis", "weekly"] });
  return (
    <details className="dashboard-customizer">
      <summary><SlidersHorizontal size={16} /> Personalizar resumen</summary>
      <div>
        <strong>Contenido y densidad</strong>
        <div className="dashboard-mode-selector" role="group" aria-label="Tipo de vista">
          <button className={value.mode === "executive" ? "active" : ""}
            aria-pressed={value.mode === "executive"} onClick={() => applyMode("executive")}>
            <BriefcaseBusiness size={15} /> Ejecutiva
          </button>
          <button className={value.mode === "operational" ? "active" : ""}
            aria-pressed={value.mode === "operational"} onClick={() => applyMode("operational")}>
            <ListChecks size={15} /> Operativa
          </button>
        </div>
        {options.map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={value[key]}
              onChange={(event) => onChange({
                ...value,
                [key]: event.target.checked,
              })}
            />
            {label}
          </label>
        ))}
        <label>
          <input type="checkbox" checked={value.showComparisons}
            onChange={(event) => onChange({ ...value, showComparisons: event.target.checked })} />
          Comparaciones y tendencias
        </label>
        <label>
          Período de comparación
          <select aria-label="Período de comparación" value={value.comparisonDays}
            onChange={(event) => onChange({ ...value,
              comparisonDays: Number(event.target.value) as 7 | 30 | 90 })}>
            <option value="7">7 días</option><option value="30">30 días</option>
            <option value="90">90 días</option>
          </select>
        </label>
        <label>
          Meta mensual
          <input aria-label="Meta mensual" type="number" min="0" step="1000"
            value={value.monthlyGoal} onChange={(event) => onChange({ ...value,
              monthlyGoal: Math.max(0, Number(event.target.value)) })} />
        </label>
        <fieldset className="dashboard-size-selector">
          <legend>Ancho de indicadores</legend>
          {[4, 3].map((columns) => (
            <label key={columns}>
              <input type="radio" name="metric-columns" value={columns}
                checked={value.metricColumns === columns}
                onChange={() => onChange({ ...value, metricColumns: columns as 3 | 4 })} />
              {columns === 4 ? "Equilibrado" : "Amplio"}
            </label>
          ))}
        </fieldset>
        <div className="dashboard-order-editor">
          <strong>Orden de los módulos</strong>
          {value.sectionOrder.map((section, index) => (
            <div key={section} draggable onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/dashboard-section", section);
            }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
              event.preventDefault();
              moveTo(event.dataTransfer.getData("text/dashboard-section") as DashboardSection, section);
            }}>
              <span className="dashboard-drag-handle"><GripVertical size={13} />{index + 1}</span>
              <label>{labels[section]}</label>
              <button aria-label={`Subir ${labels[section]}`} disabled={index === 0}
                onClick={() => move(index, -1)}><ArrowUp size={14} /></button>
              <button aria-label={`Bajar ${labels[section]}`}
                disabled={index === value.sectionOrder.length - 1}
                onClick={() => move(index, 1)}><ArrowDown size={14} /></button>
            </div>
          ))}
        </div>
        <button onClick={() => onChange(defaultDashboardPreferences)}>
          Restaurar diseño
        </button>
      </div>
    </details>
  );
}
