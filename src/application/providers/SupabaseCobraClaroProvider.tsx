import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AuthIdentity, IdentityGateway } from "../../domain/contracts/IdentityGateway";
import type { WorkspaceCommandGateway, WorkspaceData, WorkspaceQueryGateway,
  InvoicePage, InvoicePageQuery, ClientPageQuery, ClientActivityPageQuery } from "../../domain/contracts/WorkspaceGateway";
import type { ApiClientGateway } from "../../domain/contracts/ApiClientGateway";
import type { CurrentSubscription, SubscriptionGateway } from "../../domain/contracts/SubscriptionGateway";
import type { OrganizationContext, OrganizationGateway } from "../../domain/contracts/OrganizationGateway";
import { loadCurrentSubscription } from "../../modules/subscriptions/application/loadCurrentSubscription";
import { loadOrganizationContext } from "../../modules/organizations/application/loadOrganizationContext";
import { todayInTimeZone } from "../../domain/region";
import { CobraClaroContext, type CobraClaroStore } from "./CobraClaroContext";
import { createSupabaseWorkspaceActions } from "../workspace/createSupabaseWorkspaceActions";
import { withRefreshedWorkspaceActions } from "../workspace/withRefreshedWorkspaceActions";
import { withCommandActivationTelemetry } from "../workspace/activationTelemetry";
import { validateTenantComposition } from "../workspace/validateTenantComposition";
import { createIdentityActions } from "../identity/createIdentityActions";
import { createLazyExtendedActions } from "./createLazyExtendedActions";
import { emptyClients, emptySnapshot, mergePageClients, mergePageInvoices,
  organizationStoreValues, workspaceCollectionValues, workspaceFailureMessage,
  workspaceMetricValues } from "./supabaseWorkspaceState";
import { useWorkspaceRealtime } from "./useWorkspaceRealtime";
import { useCoalescedWorkspaceRefresh } from "./useCoalescedWorkspaceRefresh";
import { useCommercialRefresh } from "./useCommercialRefresh";
import { useSequencedAsyncLoad } from "./useSequencedAsyncLoad";
import { CobraClaroSliceProviders } from "./CobraClaroSliceProviders";
import { PersistenceScopeProvider } from "../../shared/hooks/PersistenceScopeContext";
import { purgeSensitiveScopedStorage } from "../../shared/lib/migrateLegacyScopedStorage";
import { createFinancialControlActions } from "./createFinancialControlActions";
export function SupabaseCobraClaroProvider({
  children,
  identityGateway,
  queryGateway,
  commandGateway,
  apiClientGateway,
  subscriptionGateway,
  organizationGateway,
}: {
  children: ReactNode;
  identityGateway: IdentityGateway;
  queryGateway: WorkspaceQueryGateway;
  commandGateway: WorkspaceCommandGateway;
  apiClientGateway: ApiClientGateway;
  subscriptionGateway: SubscriptionGateway;
  organizationGateway: OrganizationGateway;
}) {
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [organization, setOrganization] = useState<OrganizationContext | null>(null);
  const [subscription, setSubscription] = useState<CurrentSubscription | null>(null);
  const [invoicePage, setInvoicePage] = useState<InvoicePage | null>(null);
  const [invoicePageLoading, setInvoicePageLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const workspaceLoad = useSequencedAsyncLoad();
  const pageLoad = useSequencedAsyncLoad();
  const lastPageQuery = useRef<InvoicePageQuery | null>(null);
  const loadedIdentityId = useRef<string | null>(null);
  const loadIdentity = useCallback(
    async (identity: AuthIdentity | null) => {
      const sequence = workspaceLoad.next();
      if (!identity) {
        loadedIdentityId.current = null;
        setWorkspaceError(null);
        pageLoad.invalidate();
        lastPageQuery.current = null;
        setInvoicePage(null); setInvoicePageLoading(false);
        setWorkspace(null); setOrganization(null); setSubscription(null); setLoading(false);
        return;
      }
      setLoading(true); setWorkspaceError(null);
      if (
        loadedIdentityId.current !== null &&
        loadedIdentityId.current !== identity.id
      ) {
        setWorkspace(null); setOrganization(null); setSubscription(null);
        setInvoicePage(null);
      }
      try {
        const [loaded, loadedOrganization, loadedSubscription] =
          await Promise.all([
          queryGateway.loadWorkspace(),
          loadOrganizationContext(organizationGateway, identity),
          loadCurrentSubscription(subscriptionGateway),
        ]);
        const currentPageQuery = lastPageQuery.current;
        validateTenantComposition(loadedOrganization, loadedSubscription);
        const currentPageSequence = currentPageQuery
          ? pageLoad.next()
          : pageLoad.peek();
        const page = currentPageQuery
          ? await queryGateway.loadInvoicePage(currentPageQuery)
          : null;
        if (workspaceLoad.isCurrent(sequence)) {
          loadedIdentityId.current = identity.id;
          setWorkspace(loaded);
          setOrganization(loadedOrganization);
          setSubscription(loadedSubscription);
          if (pageLoad.isCurrent(currentPageSequence)) setInvoicePage(page);
        }
      } catch (cause) {
        if (workspaceLoad.isCurrent(sequence)) {
          setWorkspaceError(
            workspaceFailureMessage(
              cause,
              "No se pudo cargar el espacio de trabajo.",
            ),
          );
        }
        throw cause;
      } finally {
        if (workspaceLoad.isCurrent(sequence)) setLoading(false);
      }
    },
    [organizationGateway, pageLoad, queryGateway, subscriptionGateway, workspaceLoad],
  );
  const refresh = useCoalescedWorkspaceRefresh(identityGateway, loadIdentity);
  const refreshCommercial = useCommercialRefresh(queryGateway, setWorkspace);
  // Hojas estables para que la porción de sesión no cambie de identidad con
  // cada recálculo del store.
  const identityActions = useMemo(
    () => createIdentityActions(identityGateway),
    [identityGateway],
  );
  const searchWorkspace = useMemo(
    () => queryGateway.searchWorkspace.bind(queryGateway),
    [queryGateway],
  );
  const login = useCallback(
    async (email: string, password: string) => {
      const identity = await identityGateway.signIn(email, password);
      await loadIdentity(identity);
    },
    [identityGateway, loadIdentity],
  );
  const logout = useCallback(async () => {
    if (organization?.organizationId && organization.user.id) {
      try {
        purgeSensitiveScopedStorage(window.localStorage,
          `${organization.organizationId}:${organization.user.id}`);
      } catch { /* El cierre de sesión no depende del almacenamiento local. */ }
    }
    await identityGateway.signOut();
    await loadIdentity(null);
  }, [identityGateway, loadIdentity, organization]);
  const loadInvoicePage = useCallback(
    async (query: InvoicePageQuery) => {
      const sequence = pageLoad.next();
      lastPageQuery.current = query;
      setInvoicePageLoading(true);
      try {
        const page = await queryGateway.loadInvoicePage(query);
        if (pageLoad.isCurrent(sequence)) {
          setInvoicePage(page);
          setWorkspaceError(null);
        }
      } catch (cause) {
        if (pageLoad.isCurrent(sequence)) {
          setWorkspaceError(
            workspaceFailureMessage(
              cause,
              "No se pudo cargar la página de facturas.",
            ),
          );
        }
        throw cause;
      } finally {
        if (pageLoad.isCurrent(sequence)) setInvoicePageLoading(false);
      }
    },
    [pageLoad, queryGateway],
  );
  const loadClientPage = useCallback(
    (query: ClientPageQuery) => queryGateway.loadClientPage(query),
    [queryGateway],
  );
  const loadClientActivityPage = useCallback(
    (query: ClientActivityPageQuery) =>
      queryGateway.loadClientActivityPage(query),
    [queryGateway],
  );
  const loadTaxDocumentPage = useCallback(
    (query: import("../../domain/contracts/WorkspaceGateway").TaxDocumentPageQuery) =>
      queryGateway.loadTaxDocumentPage(query),
    [queryGateway],
  );
  const loadActivationFunnel = useCallback(
    () => queryGateway.loadActivationFunnel(),
    [queryGateway],
  );
  useEffect(() => {
    let active = true;
    const unsubscribe = identityGateway.onAuthChange((identity) => {
      if (active) {
        void loadIdentity(identity).catch(() => undefined);
      }
    });
    void identityGateway
      .getCurrentIdentity()
      .then((identity) => {
        if (active) return loadIdentity(identity);
      })
      .catch((cause) => {
        if (active) {
          setWorkspaceError(
            workspaceFailureMessage(cause, "No se pudo recuperar la sesión."),
          );
          setLoading(false);
        }
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [identityGateway, loadIdentity]);
  useWorkspaceRealtime({
    organizationId: organization?.organizationId, queryGateway, refresh,
  });
  const snapshot = workspace?.snapshot ?? emptySnapshot;
  const user = organization?.user ?? null;
  const baseClients = workspace?.clients ?? emptyClients;
  const invoices = useMemo(
    () => mergePageInvoices(snapshot.invoices, invoicePage),
    [invoicePage, snapshot.invoices],
  );
  const clients = useMemo(
    () => mergePageClients(baseClients, invoicePage),
    [baseClients, invoicePage],
  );
  const refreshAfter = useCallback(
    async <T,>(action: () => Promise<T>) => {
      const result = await action();
      await refresh();
      return result;
    },
    [refresh],
  );
  const refreshCommercialAfter = useCallback(
    async <T,>(action: () => Promise<T>) => {
      const result = await action();
      await refreshCommercial();
      return result;
    },
    [refreshCommercial],
  );
  // Grupos de acciones memorizados por separado: solo se recrean cuando
  // cambian sus entradas reales, así las porciones del store conservan su
  // identidad ante recálculos ajenos (carga, paginación, suscripción).
  const workspaceActions = useMemo(
    () =>
      createSupabaseWorkspaceActions({
        commandGateway: withCommandActivationTelemetry(commandGateway),
        apiClientGateway,
        user,
        organization,
        workspace,
        invoices,
        clients,
        createId: () => crypto.randomUUID(),
        now: () => new Date(),
        todayForTimeZone: todayInTimeZone,
      }),
    [
      apiClientGateway, clients, commandGateway, invoices, organization, user,
      workspace,
    ],
  );
  const refreshedActions = useMemo(
    () => withRefreshedWorkspaceActions(workspaceActions, refresh, refreshAfter),
    [refresh, refreshAfter, workspaceActions],
  );
  const extendedActions = useMemo(
    () =>
      createLazyExtendedActions({
        commandGateway, user, workspace, refreshAfter, refreshCommercialAfter,
      }),
    [
      commandGateway, user, workspace, refreshAfter, refreshCommercialAfter,
    ],
  );
  const financialControlActions = useMemo(
    () => createFinancialControlActions(commandGateway), [commandGateway]);
  const store = useMemo<CobraClaroStore>(
    () => ({
      ...snapshot,
      ...workspaceActions,
      ...refreshedActions,
      ...identityActions,
      ...extendedActions,
      ...financialControlActions,
      invoices,
      clients,
      ...workspaceCollectionValues(workspace),
      ...workspaceMetricValues(workspace, organization),
      invoicePage,
      invoicePageLoading,
      loadInvoicePage,
      loadClientPage,
      loadClientActivityPage,
      loadTaxDocumentPage,
      loadActivationFunnel,
      searchWorkspace,
      user,
      loading,
      workspaceError,
      runtime: "supabase",
      ...organizationStoreValues(organization, subscription),
      login,
      logout,
      refreshWorkspace: refresh,
    }),
    [
      clients, extendedActions, financialControlActions, identityActions, invoices, invoicePage,
      invoicePageLoading, loadActivationFunnel, loadClientActivityPage,
      loadTaxDocumentPage, loadClientPage, loadInvoicePage, loading,
      workspaceError, login, logout, organization, refresh, refreshedActions,
      searchWorkspace, snapshot, subscription, user, workspace,
      workspaceActions,
    ],
  );
  return (
    <PersistenceScopeProvider
      key={`${organization?.organizationId ?? "anonymous"}:${user?.id ?? "anonymous"}`}
      scope={`${organization?.organizationId ?? "anonymous"}:${user?.id ?? "anonymous"}`}
    >
      <CobraClaroContext.Provider value={store}>
        <CobraClaroSliceProviders>{children}</CobraClaroSliceProviders>
      </CobraClaroContext.Provider>
    </PersistenceScopeProvider>
  );
}
