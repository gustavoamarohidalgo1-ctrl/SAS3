import {
  useCobraClaroOperations,
  useCobraClaroPortfolio,
  useCobraClaroSession,
} from "./CobraClaroSlices";

// Capacidades nombradas por vista: cada una suscribe solo las porciones del
// store que la vista necesita (ver CobraClaroSlices.ts), así un cambio en otra
// porción no vuelve a renderizar la vista.

export function useRuntimeCapability() {
  const { runtime } = useCobraClaroSession();
  return { runtime };
}

export function useInvoiceAuthorizationCapability() {
  const { user } = useCobraClaroSession();
  const { cancelInvoice } = useCobraClaroPortfolio();
  return { user, cancelInvoice };
}

export function useOnboardingCapability() {
  const { invoices, clients, payments, promises } = useCobraClaroPortfolio();
  const { messageEvents, whatsappConnected } = useCobraClaroOperations();
  return {
    invoices,
    clients,
    payments,
    promises,
    messageEvents,
    whatsappConnected,
  };
}

export function useAutomationCapability() {
  const { runtime } = useCobraClaroSession();
  const { collectionRules, messageTemplates, saveCollectionRule } =
    useCobraClaroOperations();
  return { runtime, collectionRules, messageTemplates, saveCollectionRule };
}

export function useAnalyticsCapability() {
  const { subscription, region } = useCobraClaroSession();
  const { portfolioSummary, clientRiskSummary, loadActivationFunnel } =
    useCobraClaroPortfolio();
  return {
    portfolioSummary,
    clientRiskSummary,
    subscription,
    region,
    loadActivationFunnel,
  };
}

export function useClientsCapability() {
  const { currency, runtime, user } = useCobraClaroSession();
  const { clients, saveClient, archiveClient, recordWhatsappConsent } =
    useCobraClaroPortfolio();
  return {
    clients,
    currency,
    runtime,
    user,
    saveClient,
    archiveClient,
    recordWhatsappConsent,
  };
}
