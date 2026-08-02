import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldAlert } from "lucide-react";
import {
  useCobraClaroOperations,
  useCobraClaroPortfolio,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import type {
  PrivacyIncidentItem,
  PrivacyRequestItem,
  PrivacyWorkQueue,
} from "../../domain/contracts/WorkspaceGateway";

type RequestAction =
  | "verify_identity"
  | "start_review"
  | "complete"
  | "reject"
  | "extend";
type IncidentAction = "contain" | "report" | "notify_subjects" | "close";

const emptyQueue: PrivacyWorkQueue = { requests: [], incidents: [] };
const requestActionLabels: Record<RequestAction, string> = {
  verify_identity: "Verificar identidad",
  start_review: "Iniciar revisión",
  complete: "Completar",
  reject: "Rechazar",
  extend: "Ampliar plazo",
};
const incidentActionLabels: Record<IncidentAction, string> = {
  contain: "Contener",
  report: "Reportar",
  notify_subjects: "Notificar titulares",
  close: "Cerrar",
};

function deadline(iso: string) {
  const value = new Date(iso.includes("T") ? iso : `${iso}T12:00:00`);
  return new Intl.DateTimeFormat("es-PE", {
    dateStyle: "medium",
    timeStyle: iso.includes("T") ? "short" : undefined,
  }).format(value);
}

export function PrivacyWorkQueuePanel() {
  const { runtime } = useCobraClaroSession();
  const { requestSecureDocument } = useCobraClaroPortfolio();
  const { loadPrivacyWorkQueue, updatePrivacyRequest, updatePrivacyIncident } =
    useCobraClaroOperations();
  const [queue, setQueue] = useState(emptyQueue);
  const [loading, setLoading] = useState(runtime === "supabase");
  const [failure, setFailure] = useState("");
  const [selection, setSelection] = useState<{
    kind: "request" | "incident";
    id: string;
    action: RequestAction | IncidentAction;
  } | null>(null);

  const load = useCallback(async () => {
    if (runtime !== "supabase") return;
    setLoading(true);
    setFailure("");
    try {
      setQueue(await loadPrivacyWorkQueue());
    } catch (cause) {
      setFailure(
        cause instanceof Error
          ? cause.message
          : "No se pudo cargar la cola de privacidad.",
      );
    } finally {
      setLoading(false);
    }
  }, [loadPrivacyWorkQueue, runtime]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  if (runtime !== "supabase") return null;

  const actImmediately = async (
    kind: "request" | "incident",
    id: string,
    action: RequestAction | IncidentAction,
  ) => {
    setLoading(true);
    setFailure("");
    try {
      if (kind === "request") {
        await updatePrivacyRequest(id, action as RequestAction);
      } else {
        await updatePrivacyIncident(id, action as IncidentAction, {});
      }
      setSelection(null);
      await load();
    } catch (cause) {
      setFailure(
        cause instanceof Error ? cause.message : "No se aplicó la acción.",
      );
      setLoading(false);
    }
  };

  return (
    <section className="privacy-work-queue" aria-labelledby="privacy-queue-title">
      <div className="advanced-heading">
        <div>
          <span className="eyebrow">OPERACIÓN AAL2</span>
          <h3 id="privacy-queue-title">Cola administrativa</h3>
        </div>
        <button disabled={loading} onClick={() => void load()}>
          <RefreshCw size={15} aria-hidden="true" />
          Actualizar
        </button>
      </div>
      {failure && <p className="form-error" role="alert">{failure}</p>}
      {!failure && loading && <p role="status">Consultando plazos…</p>}
      {!loading && !failure && !queue.requests.length &&
        !queue.incidents.length && (
          <p className="empty-state" role="status">
            No hay solicitudes ni incidentes pendientes.
          </p>
        )}
      <div className="privacy-queue-grid">
        {queue.requests.map((request) => (
          <PrivacyRequestCard
            key={request.id}
            request={request}
            busy={loading}
            onImmediate={(action) =>
              void actImmediately("request", request.id, action)}
            onSelect={(action) =>
              setSelection({ kind: "request", id: request.id, action })}
            onExport={() => void (async () => {
              setLoading(true);
              setFailure("");
              try {
                await requestSecureDocument(
                  request.clientId, undefined, "privacy_export",
                );
                await load();
              } catch (cause) {
                setFailure(cause instanceof Error
                  ? cause.message : "No se solicitó la exportación.");
                setLoading(false);
              }
            })()}
          />
        ))}
        {queue.incidents.map((incident) => (
          <PrivacyIncidentCard
            key={incident.id}
            incident={incident}
            busy={loading}
            onSelect={(action) =>
              setSelection({ kind: "incident", id: incident.id, action })}
          />
        ))}
      </div>
      {selection && (
        <PrivacyActionForm
          selection={selection}
          busy={loading}
          onCancel={() => setSelection(null)}
          onSubmit={async (note, artifactPath, report) => {
            setLoading(true);
            setFailure("");
            try {
              if (selection.kind === "request") {
                await updatePrivacyRequest(
                  selection.id,
                  selection.action as RequestAction,
                  note,
                  artifactPath,
                );
              } else {
                await updatePrivacyIncident(
                  selection.id,
                  selection.action as IncidentAction,
                  report ?? { note },
                );
              }
              setSelection(null);
              await load();
            } catch (cause) {
              setFailure(
                cause instanceof Error
                  ? cause.message
                  : "No se aplicó la acción.",
              );
              setLoading(false);
            }
          }}
        />
      )}
    </section>
  );
}

function PrivacyRequestCard({
  request,
  busy,
  onImmediate,
  onSelect,
  onExport,
}: {
  request: PrivacyRequestItem;
  busy: boolean;
  onImmediate: (action: RequestAction) => void;
  onSelect: (action: RequestAction) => void;
  onExport: () => void;
}) {
  return (
    <article className="privacy-queue-card">
      <span className="status-pill">{request.status}</span>
      <h4>{request.clientName} · {request.type}</h4>
      <p>Vence {deadline(request.dueAt)}</p>
      <div className="privacy-actions">
        {!request.identityVerifiedAt && (
          <button disabled={busy}
            onClick={() => onImmediate("verify_identity")}>
            Verificar identidad
          </button>
        )}
        {request.status === "open" && (
          <button disabled={busy} onClick={() => onImmediate("start_review")}>
            Iniciar revisión
          </button>
        )}
        {request.identityVerifiedAt &&
          ["access", "portability", "export"].includes(request.type) && (
            <button disabled={busy} onClick={onExport}>
              Generar exportación
            </button>
          )}
        <button disabled={busy} onClick={() => onSelect("complete")}>
          Completar
        </button>
        <button disabled={busy} onClick={() => onSelect("reject")}>
          Rechazar
        </button>
        <button disabled={busy} onClick={() => onImmediate("extend")}>
          Ampliar
        </button>
      </div>
    </article>
  );
}

function PrivacyIncidentCard({
  incident,
  busy,
  onSelect,
}: {
  incident: PrivacyIncidentItem;
  busy: boolean;
  onSelect: (action: IncidentAction) => void;
}) {
  return (
    <article className="privacy-queue-card privacy-incident-card">
      <ShieldAlert size={18} aria-hidden="true" />
      <span className="status-pill">{incident.status}</span>
      <h4>{incident.summary}</h4>
      <p>Notificar antes de {deadline(incident.notificationDueAt)}</p>
      <div className="privacy-actions">
        <button disabled={busy} onClick={() => onSelect("contain")}>
          Contener
        </button>
        <button disabled={busy} onClick={() => onSelect("report")}>
          Reportar
        </button>
        <button disabled={busy} onClick={() => onSelect("notify_subjects")}>
          Notificar titulares
        </button>
        <button disabled={busy} onClick={() => onSelect("close")}>
          Cerrar
        </button>
      </div>
    </article>
  );
}

function PrivacyActionForm({
  selection,
  busy,
  onCancel,
  onSubmit,
}: {
  selection: {
    kind: "request" | "incident";
    action: RequestAction | IncidentAction;
  };
  busy: boolean;
  onCancel: () => void;
  onSubmit: (
    note: string,
    artifactPath?: string,
    report?: Record<string, unknown>,
  ) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [artifactPath, setArtifactPath] = useState("");
  const [report, setReport] = useState({
    nature: "",
    dataTypes: "",
    consequences: "",
    measures: "",
    contact: "",
    affectedSubjects: "",
    digital: false,
  });
  const isReport = selection.action === "report";
  const label = selection.kind === "request"
    ? requestActionLabels[selection.action as RequestAction]
    : incidentActionLabels[selection.action as IncidentAction];
  return (
    <form
      className="privacy-action-form"
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit(
          note,
          artifactPath || undefined,
          isReport
            ? {
                ...report,
                dataTypes: report.dataTypes.split(",").map((item) => item.trim())
                  .filter(Boolean),
                affectedSubjects: report.affectedSubjects || undefined,
              }
            : undefined,
        );
      }}
    >
      <h4>{label}</h4>
      {isReport ? (
        <div className="privacy-report-fields">
          {(["nature", "dataTypes", "consequences", "measures", "contact",
            "affectedSubjects"] as const).map((field) => (
            <label key={field}>
              {field === "dataTypes" ? "Tipos de datos, separados por coma"
                : field === "affectedSubjects" ? "Titulares afectados"
                : field}
              <input
                required={field !== "affectedSubjects"}
                minLength={field === "contact" ? 5
                  : field === "dataTypes" ? 1
                  : field === "affectedSubjects" ? undefined : 10}
                min={field === "affectedSubjects" ? 0 : undefined}
                type={field === "affectedSubjects" ? "number" : "text"}
                value={report[field]}
                onChange={(event) =>
                  setReport({ ...report, [field]: event.target.value })}
              />
            </label>
          ))}
          <label className="client-consent">
            <input type="checkbox" checked={report.digital}
              onChange={(event) =>
                setReport({ ...report, digital: event.target.checked })} />
            Incidente de seguridad digital
          </label>
        </div>
      ) : (
        <label>
          Sustento o alcance
          <textarea required minLength={10} maxLength={2000}
            value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
      )}
      {selection.action === "complete" && (
        <label>
          Ruta del artefacto entregado (opcional)
          <input value={artifactPath}
            onChange={(event) => setArtifactPath(event.target.value)} />
        </label>
      )}
      <div className="privacy-actions">
        <button type="button" onClick={onCancel}>Cancelar</button>
        <button className="primary-button" disabled={busy}>
          {busy ? "Aplicando…" : "Confirmar acción"}
        </button>
      </div>
    </form>
  );
}
