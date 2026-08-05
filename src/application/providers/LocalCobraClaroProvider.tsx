import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { todayInTimeZone } from "../../domain/region";
import type { CurrentUser, TeamMember } from "../../domain/models";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import type {
  InvoicePage,
  InvoicePageQuery,
  ClientPageQuery,
  ClientActivityPageQuery,
  TaxDocumentPageQuery,
} from "../../domain/contracts/WorkspaceGateway";
import { CobraClaroContext, type CobraClaroStore } from "./CobraClaroContext";
import { CobraClaroSliceProviders } from "./CobraClaroSliceProviders";
import { PersistenceScopeProvider } from "../../shared/hooks/PersistenceScopeContext";
import { createLocalExtendedActionProxies } from "./createLocalExtendedActionProxies";
import { loadInvoicePage as executeLoadInvoicePage } from "../../modules/invoicing/application/loadInvoicePage";
import { loadClientPage as executeLoadClientPage } from "../../modules/clients/application/loadClientPage";
import {
  initialClients,
  loadLocalSnapshot,
  localRegion,
} from "../workspace/localWorkspaceState";
import { LOCAL_USER_KEY, readLocalUser } from "./localSession";
import { createLocalCobraClaroStore } from "./createLocalCobraClaroStore";
import { loadClientActivityPage as executeLoadClientActivityPage } from "../../modules/clients/application/loadClientActivityPage";

export function LocalCobraClaroProvider({
  children,
  repository,
}: {
  children: ReactNode;
  repository: CobraClaroRepository;
}) {
  const [state, setState] = useState<CobraClaroSnapshot>(() =>
    loadLocalSnapshot(repository),
  );
  const [user, setUser] = useState<CurrentUser | null>(() =>
    readLocalUser(sessionStorage),
  );
  const [invoicePage, setInvoicePage] = useState<InvoicePage | null>(null);
  const clients = state.clients ?? initialClients;

  useEffect(() => {
    repository.save(state);
  }, [repository, state]);

  useEffect(() => {
    if (user) sessionStorage.setItem(LOCAL_USER_KEY, JSON.stringify(user));
    else sessionStorage.removeItem(LOCAL_USER_KEY);
  }, [user]);

  const loadInvoicePage = useCallback(
    async (query: InvoicePageQuery) => {
      setInvoicePage(
        executeLoadInvoicePage(
          state.invoices,
          clients,
          query,
          todayInTimeZone(localRegion.timezone),
        ),
      );
    },
    [clients, state.invoices],
  );
  const loadClientPage = useCallback(
    async (query: ClientPageQuery) =>
      executeLoadClientPage(
        clients,
        state.invoices,
        query,
        todayInTimeZone(localRegion.timezone),
      ),
    [clients, state.invoices],
  );
  const loadClientActivityPage = useCallback(
    async (query: ClientActivityPageQuery) =>
      executeLoadClientActivityPage(state, query),
    [state],
  );
  const loadTaxDocumentPage = useCallback(
    async (query: TaxDocumentPageQuery) => {
      void query;
      return { items: [], hasMore: false };
    },
    [],
  );

  // Las acciones extendidas leen el estado vigente vía ref para que los proxis
  // conserven su identidad entre recálculos del store.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const loadExtended = useCallback(
    async () =>
      (await import("./createLocalExtendedActions")).createLocalExtendedActions({
        state: stateRef.current,
        setState,
        setUser,
      }),
    [setState, setUser],
  );
  /* eslint-disable react-hooks/refs -- loadExtended solo se invoca al
     ejecutar una acción, nunca durante el render. */
  const extendedActions = useMemo(
    () => createLocalExtendedActionProxies(loadExtended),
    [loadExtended],
  );
  /* eslint-enable react-hooks/refs */

  const teamMembers = useMemo<TeamMember[]>(
    () =>
      user
        ? [{
            id: user.id,
            name: user.name,
            role: user.role,
            createdAt: new Date(0).toISOString(),
          }]
        : [],
    [user],
  );

  const core = useMemo(
    () =>
      createLocalCobraClaroStore({
        state,
        clients,
        user,
        teamMembers,
        extendedActions,
        loadInvoicePage,
        loadClientPage,
        loadClientActivityPage,
        loadTaxDocumentPage,
        setState,
      }),
    [
      clients,
      extendedActions,
      loadClientActivityPage,
      loadClientPage,
      loadInvoicePage,
      loadTaxDocumentPage,
      state,
      teamMembers,
      user,
    ],
  );

  // La página de facturas se compone fuera del núcleo: cambiarla no debe
  // invalidar las porciones de sesión ni de operaciones.
  const store = useMemo<CobraClaroStore>(
    () => ({ ...core, invoicePage }),
    [core, invoicePage],
  );

  return (
    <PersistenceScopeProvider key={`demo:${user?.id ?? "anonymous"}`}
      scope={`demo:${user?.id ?? "anonymous"}`}>
      <CobraClaroContext.Provider value={store}>
        <CobraClaroSliceProviders>{children}</CobraClaroSliceProviders>
      </CobraClaroContext.Provider>
    </PersistenceScopeProvider>
  );
}
