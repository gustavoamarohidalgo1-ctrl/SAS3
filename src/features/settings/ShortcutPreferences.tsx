import { Keyboard } from "lucide-react";
import { usePersistentObject } from "../../shared/hooks/usePersistentObject";

const defaults = { dashboard: "1", portfolio: "2", clients: "3",
  operations: "4", newInvoice: "n", import: "i" };
const labels: Record<keyof typeof defaults, string> = {
  dashboard: "Abrir Resumen", portfolio: "Abrir Cartera", clients: "Abrir Clientes",
  operations: "Abrir Agenda", newInvoice: "Crear factura", import: "Importar CSV",
};

export function ShortcutPreferences() {
  const [shortcuts, setShortcuts] = usePersistentObject("cobraclaro:shortcuts", defaults);
  return <section className="panel shortcut-preferences">
    <div className="advanced-heading"><div><span className="eyebrow">ATAJOS CONFIGURABLES</span>
      <h2>Teclado operativo</h2></div><Keyboard /></div>
    <p>Combina Alt con la tecla elegida. ⌘/Ctrl + K siempre abre la paleta.</p>
    <div>{(Object.keys(defaults) as Array<keyof typeof defaults>).map((key) =>
      <label key={key}><span>{labels[key]}</span><kbd>Alt</kbd>
        <input maxLength={1} aria-label={`Atajo para ${labels[key]}`}
          value={shortcuts[key]} onChange={(event) => setShortcuts({
            ...shortcuts, [key]: event.target.value.toLowerCase(),
          })} /></label>)}</div>
  </section>;
}
