import { useEffect, useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import type { ImportResult } from "../../../domain/models";
import { useAccessibleDialog } from "../../../shared/hooks/useAccessibleDialog";
import { ImportMappingPanel } from "./ImportMappingPanel";
import { scopedStorageKey, usePersistenceScope } from "../../../shared/hooks/PersistenceScopeContext";

export function ImportModal({
  onClose,
  onImport,
}: {
  onClose: () => void;
  onImport: (csv: string) => Promise<ImportResult>;
}) {
  const scope = usePersistenceScope();
  const preferencesKey = scopedStorageKey("cobraclaro:experience-preferences", scope);
  const importDraftKey = scopedStorageKey("cobraclaro:import-draft", scope);
  const [content, setContent] = useState(() => {
    try {
      const preferences = JSON.parse(window.localStorage?.getItem(
        preferencesKey,
      ) ?? "null");
      return preferences?.recoverDrafts
        ? window.localStorage?.getItem(importDraftKey) ?? "" : "";
    } catch { return ""; }
  });
  const [result, setResult] = useState<ImportResult>();
  const dialogRef = useRef<HTMLElement>(null);
  useAccessibleDialog(dialogRef, onClose);
  useEffect(() => {
    try { if (content) window.localStorage?.setItem(importDraftKey, content); }
    catch { /* El borrador local es opcional. */ }
  }, [content, importDraftKey]);

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="modal import-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <span className="eyebrow">IMPORTACIÓN SEGURA</span>
            <h2 id="import-title">Importar cartera CSV</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>
        <label className="file-picker">
          <Upload size={18} />
          Seleccionar archivo CSV
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (file) setContent(await file.text());
            }}
          />
        </label>
        <label>
          Vista previa editable
          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder={
              "ruc,factura,monto,emision,vencimiento\n" +
              "20518476321,F001-00901,1750,2026-07-27,2026-08-26"
            }
            rows={7}
          />
        </label>
        <p className="csv-help">
          Columnas obligatorias: ruc, factura, monto, emision, vencimiento.
          Fechas en formato AAAA-MM-DD.
        </p>
        <ImportMappingPanel content={content} onChange={setContent} />
        {result && (
          <div
            className={`import-result ${
              result.errors.length ? "warning" : "success"
            }`}
          >
            <strong>
              {result.queued
                ? "Importación grande en cola"
                : `${result.imported} importadas · ${result.skipped} duplicadas`}
            </strong>
            {result.jobId && <span>Proceso: {result.jobId}</span>}
            {result.errors.slice(0, 4).map((error) => (
              <span key={error}>{error}</span>
            ))}
          </div>
        )}
        <button
          className="primary-button full-button"
          onClick={async () => {
            const next = await onImport(content);
            setResult(next);
            if (next.imported || next.queued) window.localStorage?.removeItem(importDraftKey);
          }}
        >
          <Upload size={18} /> Validar e importar
        </button>
      </section>
    </div>
  );
}
