import { useEffect, useState } from "react";
import { FileText, Plus, Search } from "lucide-react";
import type {
  ClientActivityPage,
  ClientActivityPageQuery,
  ClientPage,
  ClientPageCursor,
  ClientPageQuery,
} from "../../domain/contracts/WorkspaceGateway";
import { useClientsCapability } from "../../application/providers/CobraClaroCapabilities";
import { can } from "../../modules/identity/domain/permissions";
import { ClientForm, type ClientDraft } from "./ClientForm";
import { ClientCard } from "./ClientCard";
import { ClientActivityPanel } from "./ClientActivityPanel";
import { ContactConsentForm } from "./ContactConsentForm";
import type { Client } from "../../domain/models";
import { useAppRouter } from "../../app/router";
export function ClientsView({
  taxIdLabel,
  loadClientPage,
  loadClientActivityPage,
  locale,
}: {
  taxIdLabel: string;
  loadClientPage: (query: ClientPageQuery) => Promise<ClientPage>;
  loadClientActivityPage: (query: ClientActivityPageQuery) =>
    Promise<ClientActivityPage>;
  locale: string;
}) {
  const {
    clients,
    currency,
    runtime,
    user,
    saveClient,
    archiveClient,
    recordWhatsappConsent,
  } = useClientsCapability();
  const { search: routeSearch } = useAppRouter();
  const [search, setSearch] = useState(() => {
    const params = new URLSearchParams(routeSearch);
    const focused = clients.find((client) => client.id === params.get("focus"));
    return params.get("q") ?? focused?.name ?? "";
  });
  const [page, setPage] = useState<ClientPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [cursorHistory, setCursorHistory] =
    useState<(ClientPageCursor | undefined)[]>([undefined]);
  const [editing, setEditing] = useState<ClientDraft | null>();
  const [busy, setBusy] = useState(false);
  const [historyClient, setHistoryClient] = useState<Client>();
  const [consentClient, setConsentClient] = useState<Client>();
  const mayManage = Boolean(user && can(user.role, "client:manage"));
  const pageSize = 24;
  const requestPage = async (
    cursor: ClientPageCursor | undefined,
    nextPageIndex: number,
  ) => {
    setLoading(true);
    setError("");
    try {
      const result = await loadClientPage({
        search,
        pageSize,
        cursor,
      });
      setPage(result);
      setPageIndex(nextPageIndex);
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo consultar el directorio.",
      );
      return false;
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCursorHistory([undefined]);
      void requestPage(undefined, 0);
    }, 300);
    return () => window.clearTimeout(timer);
    // requestPage intentionally follows the current search value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadClientPage, search]);
  const next = async () => {
    if (!page?.nextCursor) return;
    const nextIndex = pageIndex + 1;
    if (await requestPage(page.nextCursor, nextIndex)) {
      const history = cursorHistory.slice(0, nextIndex);
      history[nextIndex] = page.nextCursor;
      setCursorHistory(history);
    }
  };
  const previous = async () => {
    if (pageIndex === 0) return;
    await requestPage(cursorHistory[pageIndex - 1], pageIndex - 1);
  };

  const items = page?.items ?? [];

  return (
    <>
      <section className="client-directory-toolbar panel">
        <div>
          <span className="eyebrow">DIRECTORIO AUTORITATIVO</span>
          <h2>Clientes</h2>
        </div>
        <label className="table-search">
          <Search size={16} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Buscar nombre o ${taxIdLabel}…`}
          />
        </label>
        {mayManage && (
          <button
            className="primary-button"
            onClick={() => setEditing(null)}
            aria-label="Crear cliente"
          >
            <Plus size={16} /> Nuevo cliente
          </button>
        )}
      </section>

      {editing !== undefined && (
        <ClientForm
          client={
            editing?.id
              ? items.find((item) => item.client.id === editing.id)?.client
              : undefined
          }
          currency={currency}
          taxIdLabel={taxIdLabel}
          busy={busy}
          onCancel={() => setEditing(undefined)}
          onSave={(draft) => {
            setBusy(true);
            void saveClient(draft)
              .then(() => requestPage(undefined, 0))
              .then(() => setEditing(undefined))
              .catch((cause) =>
                setError(
                  cause instanceof Error
                    ? cause.message
                    : "No se pudo guardar el cliente.",
                ),
              )
              .finally(() => setBusy(false));
          }}
        />
      )}
      {consentClient && (
        <ContactConsentForm
          client={consentClient}
          onCancel={() => setConsentClient(undefined)}
          onSubmit={async (granted, source, evidenceRef) => {
            await recordWhatsappConsent(
              consentClient.id,
              granted,
              source,
              evidenceRef,
            );
            await requestPage(undefined, 0);
          }}
        />
      )}

      <div className="client-grid" aria-busy={loading}>
        {items.map((item) => (
          <ClientCard
            key={item.client.id}
            item={item}
            taxIdLabel={taxIdLabel}
            mayManage={mayManage}
            busy={busy}
            onEdit={() =>
              setEditing({ ...item.client, email: item.client.email ?? "" })
            }
            onArchive={() => {
              setBusy(true);
              void archiveClient(item.client.id)
                .then(() => requestPage(undefined, 0))
                .catch((cause) =>
                  setError(
                    cause instanceof Error
                      ? cause.message
                      : "No se pudo archivar el cliente.",
                  ),
                )
                .finally(() => setBusy(false));
            }}
            onHistory={() => setHistoryClient(item.client)}
            onConsent={runtime === "supabase"
              ? () => setConsentClient(item.client) : undefined}
          />
        ))}
      </div>
      {historyClient && (
        <ClientActivityPanel
          client={historyClient}
          locale={locale}
          loadPage={loadClientActivityPage}
          onClose={() => setHistoryClient(undefined)}
        />
      )}

      {items.length === 0 && !loading && (
        <div className="empty-state panel">
          <FileText size={30} />
          <strong>No encontramos clientes</strong>
          <span>Prueba con otro nombre o identificador fiscal.</span>
        </div>
      )}
      {items.length === 0 && loading && (
        <div className="empty-state panel">
          <strong>Consultando el directorio autoritativo…</strong>
        </div>
      )}
      <div className="portfolio-pagination" aria-live="polite">
        <span>{error || `Página ${pageIndex + 1}`}</span>
        <div>
          <button
            type="button"
            disabled={pageIndex === 0 || loading}
            onClick={() => void previous()}
          >
            Anterior
          </button>
          <button
            type="button"
            disabled={!page?.hasMore || loading}
            onClick={() => void next()}
          >
            {loading ? "Consultando…" : "Siguiente"}
          </button>
        </div>
      </div>
    </>
  );
}
