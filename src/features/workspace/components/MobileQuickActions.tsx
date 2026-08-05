import { useEffect, useRef, useState } from "react";
import { FilePlus2, ListTodo, Search, Upload, X, Zap } from "lucide-react";
import { useAccessibleDialog } from "../../../shared/hooks/useAccessibleDialog";

export function MobileQuickActions({
  onNewInvoice,
  onImport,
  onPriorities,
}: {
  onNewInvoice: () => void;
  onImport: () => void;
  onPriorities: () => void;
}) {
  const [open, setOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  useAccessibleDialog(sheetRef, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [open]);

  const run = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <>
      <button className="mobile-quick-trigger" aria-label="Abrir acciones rápidas"
        aria-expanded={open} onClick={() => setOpen(true)}>
        <Zap size={20} />
      </button>
      {open && (
        <div className="mobile-action-backdrop" role="presentation" onMouseDown={() => setOpen(false)}>
          <div ref={sheetRef} tabIndex={-1} className="mobile-action-sheet" role="dialog"
            aria-modal="true" aria-labelledby="mobile-actions-title"
            onMouseDown={(event) => event.stopPropagation()}>
            <div className="mobile-sheet-handle" />
            <header>
              <div><small>ACCESO DIRECTO</small><h2 id="mobile-actions-title">¿Qué deseas hacer?</h2></div>
              <button aria-label="Cerrar acciones" onClick={() => setOpen(false)}><X size={18} /></button>
            </header>
            <button onClick={() => run(onNewInvoice)}><span><FilePlus2 /></span>
              <div><strong>Nueva factura</strong><small>Registra un documento en segundos</small></div></button>
            <button onClick={() => run(onImport)}><span><Upload /></span>
              <div><strong>Importar cartera</strong><small>Carga y valida un archivo CSV</small></div></button>
            <button onClick={() => run(onPriorities)}><span><ListTodo /></span>
              <div><strong>Prioridades del día</strong><small>Abre tu bandeja operativa ordenada</small></div></button>
            <button onClick={() => run(() => window.dispatchEvent(new Event("cobraclaro:focus-search")))}>
              <span><Search /></span><div><strong>Buscar en todo</strong><small>Clientes, facturas y operaciones</small></div>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
