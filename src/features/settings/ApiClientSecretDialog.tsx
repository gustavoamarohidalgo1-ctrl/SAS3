import { useRef } from "react";
import { Check, Copy } from "lucide-react";
import type { ApiClientSecret } from "../../domain/contracts/ApiClientGateway";
import { useAccessibleDialog } from "../../shared/hooks/useAccessibleDialog";

export function ApiClientSecretDialog({
  secret,
  copied,
  onCopy,
  onDismiss,
}: {
  secret: ApiClientSecret;
  copied: boolean;
  onCopy: () => Promise<void>;
  onDismiss: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useAccessibleDialog(dialogRef, onDismiss);
  return (
    <div className="modal-backdrop">
      <div ref={dialogRef} className="modal api-secret-modal" role="dialog"
        aria-modal="true" aria-labelledby="api-secret-title" tabIndex={-1}>
        <div className="api-secret-success"><Check size={20} /></div>
        <h2 id="api-secret-title">Guarda esta clave ahora</h2>
        <p className="modal-subtitle">
          CobraClaro no puede volver a mostrarla. Si se pierde, deberás rotarla.
        </p>
        <code className="api-secret-value">{secret.apiKey}</code>
        <button className="secondary-button full-button"
          onClick={() => void onCopy()}>
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? "Copiada" : "Copiar clave"}
        </button>
        <button className="primary-button full-button" onClick={onDismiss}>
          Ya la guardé
        </button>
      </div>
    </div>
  );
}
