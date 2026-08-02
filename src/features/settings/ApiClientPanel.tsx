import { useCallback, useEffect, useState } from "react";
import { Ban, KeyRound, Plus, RotateCw } from "lucide-react";
import {
  type ApiClient,
  type ApiClientSecret,
} from "../../domain/contracts/ApiClientGateway";
import { can } from "../../modules/identity/domain/permissions";
import {
  useCobraClaroOperations,
  useCobraClaroSession,
} from "../../application/providers/CobraClaroSlices";
import {
  ApiClientCreateDialog,
} from "./ApiClientDialogs";
import { ApiClientSecretDialog } from "./ApiClientSecretDialog";
import { apiClientScopeLabels } from "./apiClientPresentation";

function stateFor(client: ApiClient) {
  if (client.revokedAt) return { label: "Revocada", tone: "revoked" };
  if (client.expiresAt <= new Date().toISOString()) {
    return { label: "Vencida", tone: "expired" };
  }
  return { label: "Activa", tone: "active" };
}

function shortDate(value?: string) {
  if (!value) return "Nunca";
  return new Intl.DateTimeFormat("es-PE", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function ApiClientPanel() {
  const { user, runtime } = useCobraClaroSession();
  const { loadApiClients, createApiClient, rotateApiClient, revokeApiClient } =
    useCobraClaroOperations();
  const canManage = Boolean(user && can(user.role, "integration:manage"));
  const allowed = canManage && runtime === "supabase";
  const [clients, setClients] = useState<ApiClient[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string>();
  const [error, setError] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState<ApiClientSecret>();
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async () => {
    if (!allowed) return;
    setLoading(true);
    setError(undefined);
    try {
      setClients(await loadApiClients());
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudieron cargar las credenciales.",
      );
    } finally {
      setLoading(false);
    }
  }, [allowed, loadApiClients]);

  useEffect(() => {
    if (!allowed) return;
    let active = true;
    void Promise.resolve()
      .then(() => {
        if (active) setLoading(true);
        return loadApiClients();
      })
      .then((loaded) => {
        if (active) {
          setClients(loaded);
          setError(undefined);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "No se pudieron cargar las credenciales.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [allowed, loadApiClients]);

  if (!canManage) return null;
  if (!allowed) {
    return (
      <section className="api-client-panel" aria-labelledby="api-client-title">
        <div className="api-client-heading">
          <div className="setting-icon">
            <KeyRound size={22} />
          </div>
          <div>
            <h3 id="api-client-title">Integraciones API</h3>
            <p>
              Conecta el runtime autoritativo para administrar claves, scopes y
              cuotas reales.
            </p>
          </div>
          <button className="api-primary-action" disabled>
            Runtime local
          </button>
        </div>
      </section>
    );
  }

  const showSecret = (nextSecret: ApiClientSecret) => {
    setSecret(nextSecret);
    setCopied(false);
  };

  return (
    <>
      <section className="api-client-panel" aria-labelledby="api-client-title">
        <div className="api-client-heading">
          <div className="setting-icon">
            <KeyRound size={22} />
          </div>
          <div>
            <h3 id="api-client-title">Integraciones API</h3>
            <p>
              Credenciales rotables con scopes, expiración y cuota independiente.
            </p>
            <a className="api-doc-link" href="/developers/">
              Documentación para desarrolladores
            </a>
          </div>
          <button
            className="api-primary-action"
            onClick={() => setCreating(true)}
          >
            <Plus size={14} />
            Nueva credencial
          </button>
        </div>

        {error && <p className="api-panel-error">{error}</p>}
        {loading ? (
          <p className="api-panel-empty">Cargando credenciales…</p>
        ) : clients.length === 0 ? (
          <p className="api-panel-empty">
            Aún no hay integradores. Crea una clave con el alcance mínimo.
          </p>
        ) : (
          <div className="api-client-list">
            {clients.map((client) => {
              const state = stateFor(client);
              const active = state.tone === "active";
              return (
                <article className="api-client-row" key={client.id}>
                  <div>
                    <div className="api-client-name">
                      <strong>{client.name}</strong>
                      <span className={`api-state ${state.tone}`}>
                        {state.label}
                      </span>
                      <span className={`api-environment ${client.environment}`}>
                        {client.environment === "production"
                          ? "Producción"
                          : "Sandbox"}
                      </span>
                    </div>
                    <code>{client.keyPrefix}_••••••••</code>
                    <small>
                      {client.scopes
                        .map((scope) => apiClientScopeLabels[scope])
                        .join(" · ")}
                    </small>
                    <small>
                      Contacto: {client.contactName} · {client.contactEmail}
                    </small>
                  </div>
                  <dl>
                    <div>
                      <dt>Cuota</dt>
                      <dd>{client.requestsPerMinute}/min</dd>
                    </div>
                    <div>
                      <dt>Último uso</dt>
                      <dd>{shortDate(client.lastUsedAt)}</dd>
                    </div>
                    <div>
                      <dt>Expira</dt>
                      <dd>{shortDate(client.expiresAt)}</dd>
                    </div>
                  </dl>
                  <div className="api-client-actions">
                    <button
                      disabled={!active || busyId === client.id}
                      onClick={async () => {
                        if (
                          !window.confirm(
                            "La clave anterior dejará de funcionar inmediatamente. ¿Rotar?",
                          )
                        ) {
                          return;
                        }
                        setBusyId(client.id);
                        setError(undefined);
                        try {
                          showSecret(await rotateApiClient(client));
                          await refresh();
                        } catch (cause) {
                          setError(
                            cause instanceof Error
                              ? cause.message
                              : "No se pudo rotar la credencial.",
                          );
                        } finally {
                          setBusyId(undefined);
                        }
                      }}
                    >
                      <RotateCw size={13} />
                      Rotar
                    </button>
                    <button
                      className="api-revoke"
                      disabled={!active || busyId === client.id}
                      onClick={async () => {
                        if (
                          !window.confirm(
                            "La revocación es inmediata. ¿Revocar esta credencial?",
                          )
                        ) {
                          return;
                        }
                        setBusyId(client.id);
                        setError(undefined);
                        try {
                          await revokeApiClient(client);
                          await refresh();
                        } catch (cause) {
                          setError(
                            cause instanceof Error
                              ? cause.message
                              : "No se pudo revocar la credencial.",
                          );
                        } finally {
                          setBusyId(undefined);
                        }
                      }}
                    >
                      <Ban size={13} />
                      Revocar
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {creating && (
        <ApiClientCreateDialog
          busy={loading}
          error={error}
          onClose={() => {
            setCreating(false);
            setError(undefined);
          }}
          onCreate={async (input) => {
            setLoading(true);
            setError(undefined);
            try {
              showSecret(await createApiClient(input));
              setCreating(false);
              await refresh();
            } catch (cause) {
              setError(
                cause instanceof Error
                  ? cause.message
                  : "No se pudo crear la credencial.",
              );
            } finally {
              setLoading(false);
            }
          }}
        />
      )}

      {secret && (
        <ApiClientSecretDialog
          secret={secret}
          copied={copied}
          onCopy={async () => {
            try {
              await navigator.clipboard.writeText(secret.apiKey);
              setCopied(true);
            } catch {
              setError("El navegador no permitió copiar la clave.");
            }
          }}
          onDismiss={() => {
            setSecret(undefined);
            setCopied(false);
          }}
        />
      )}
    </>
  );
}
