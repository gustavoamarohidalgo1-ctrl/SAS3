import { useRef, useState, type FormEvent } from "react";
import { KeyRound, X } from "lucide-react";
import {
  apiClientScopes,
  type ApiClientScope,
} from "../../domain/contracts/ApiClientGateway";
import type { CreateApiClientInput } from "../../modules/integrations/application/manageApiClients";
import { apiClientScopeLabels } from "./apiClientPresentation";
import { useAccessibleDialog } from "../../shared/hooks/useAccessibleDialog";

export function ApiClientCreateDialog({
  busy,
  error,
  onClose,
  onCreate,
}: {
  busy: boolean;
  error?: string;
  onClose: () => void;
  onCreate: (input: CreateApiClientInput) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [environment, setEnvironment] = useState<"sandbox" | "production">(
    "sandbox",
  );
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [quota, setQuota] = useState(120);
  const [validityDays, setValidityDays] = useState(90);
  const [scopes, setScopes] = useState<ApiClientScope[]>(["portfolio:read"]);
  const dialogRef = useRef<HTMLFormElement>(null);
  useAccessibleDialog(dialogRef, onClose);

  const toggleScope = (scope: ApiClientScope) => {
    setScopes((current) =>
      current.includes(scope)
        ? current.filter((candidate) => candidate !== scope)
        : [...current, scope],
    );
  };

  return (
    <div className="modal-backdrop">
      <form
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="api-client-create-title"
        tabIndex={-1}
        className="modal api-client-modal"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void onCreate({
            name,
            environment,
            contactName,
            contactEmail,
            scopes,
            requestsPerMinute: quota,
            validityDays,
          });
        }}
      >
        <div className="modal-header">
          <div>
            <h2 id="api-client-create-title">Nueva credencial API</h2>
            <p className="modal-subtitle">
              Asigna solo los recursos que el integrador necesita.
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>
        {error && <p className="api-panel-error">{error}</p>}
        <label>
          Nombre del integrador
          <input
            required
            minLength={3}
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="ERP regional"
          />
        </label>
        <div className="form-row">
          <label>
            Entorno
            <select
              value={environment}
              onChange={(event) =>
                setEnvironment(event.target.value as "sandbox" | "production")
              }
            >
              <option value="sandbox">Sandbox</option>
              <option value="production">Producción</option>
            </select>
          </label>
          <label>
            Contacto operativo
            <input
              required
              minLength={3}
              maxLength={100}
              value={contactName}
              onChange={(event) => setContactName(event.target.value)}
              placeholder="Ana Integraciones"
            />
          </label>
        </div>
        <p className="modal-subtitle" aria-live="polite">
          {environment === "sandbox"
            ? "Sandbox entrega únicamente clientes y facturas sintéticos."
            : "Producción permite leer la cartera real autorizada."}
        </p>
        <label>
          Correo operativo
          <input
            required
            type="email"
            maxLength={254}
            value={contactEmail}
            onChange={(event) => setContactEmail(event.target.value)}
            placeholder="integraciones@empresa.com"
          />
        </label>
        <div className="form-row">
          <label>
            Solicitudes por minuto
            <input
              type="number"
              min={10}
              max={3000}
              value={quota}
              onChange={(event) => setQuota(Number(event.target.value))}
            />
          </label>
          <label>
            Vigencia
            <select
              value={validityDays}
              onChange={(event) => setValidityDays(Number(event.target.value))}
            >
              <option value={30}>30 días</option>
              <option value={90}>90 días</option>
              <option value={180}>180 días</option>
              <option value={365}>365 días</option>
            </select>
          </label>
        </div>
        <fieldset className="api-scope-fieldset">
          <legend>Permisos de lectura</legend>
          {apiClientScopes.map((scope) => (
            <label key={scope}>
              <input
                type="checkbox"
                checked={scopes.includes(scope)}
                onChange={() => toggleScope(scope)}
              />
              <span>
                <strong>{apiClientScopeLabels[scope]}</strong>
                <small>{scope}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <p className="modal-note">
          <KeyRound size={15} />
          La clave completa se mostrará una sola vez.
        </p>
        <button className="primary-button full-button" disabled={busy}>
          Crear credencial
        </button>
      </form>
    </div>
  );
}
