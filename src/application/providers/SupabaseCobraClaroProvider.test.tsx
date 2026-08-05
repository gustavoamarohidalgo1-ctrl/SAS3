// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { IdentityGateway } from "../../domain/contracts/IdentityGateway";
import type { OrganizationContext } from "../../domain/contracts/OrganizationGateway";
import type { SubscriptionGateway } from "../../domain/contracts/SubscriptionGateway";
import type {
  InvoicePage,
  WorkspaceCommandGateway,
  WorkspaceData,
  WorkspaceQueryGateway,
} from "../../domain/contracts/WorkspaceGateway";
import type { ApiClientGateway } from "../../domain/contracts/ApiClientGateway";
import { trialSubscription } from "../../modules/subscriptions/application/loadCurrentSubscription";
import {
  emptyClientRiskSummary,
  emptyPortfolioSummary,
  emptyPortfolioWindow,
  emptySnapshot,
  emptyWeeklyValueReport,
} from "./supabaseWorkspaceState";
import { SupabaseCobraClaroProvider } from "./SupabaseCobraClaroProvider";
import { useCobraClaro } from "./CobraClaroContext";

afterEach(cleanup);

const identity = { id: "user-1", email: "owner@example.test" };

function organizationFor(id = identity.id): OrganizationContext {
  return {
    organizationId: "organization-1",
    user: {
      id,
      email: identity.email,
      name: "Owner Test",
      role: "owner",
      organizationName: "Distribuidora Test",
    },
    region: {
      countryCode: "PE",
      currency: "PEN",
      timezone: "America/Lima",
      locale: "es-PE",
      taxIdLabel: "RUC",
      taxProvider: "tax-pe-v1",
      dataRegion: "south-america-west",
      retentionDays: 2555,
    },
    memberCount: 1,
    teamMembers: [],
    enabledCapabilities: ["dashboard", "portfolio", "settings"],
  };
}

function emptyWorkspace(): WorkspaceData {
  return {
    clients: [],
    snapshot: emptySnapshot,
    portfolioSummary: emptyPortfolioSummary,
    clientRiskSummary: emptyClientRiskSummary,
    portfolioWindow: emptyPortfolioWindow,
    weeklyValueReport: emptyWeeklyValueReport("2026-08-02"),
    salesOrders: [],
    notifications: [],
    secureDocuments: [],
    administrativeAudit: [],
    importJobs: [],
    messageTemplateDrafts: [],
    taxDocuments: [],
    bankMovements: [],
    collectionTasks: [],
    invoiceDisputes: [],
    collectionRules: [],
    messageEvents: [],
    messageTemplates: [],
    whatsappConnected: false,
    operationsWindow: {
      pendingTaskCount: 0,
      openDisputeCount: 0,
      tasksTruncated: false,
      disputesTruncated: false,
    },
  };
}

function providerHarness(options?: { organization?: OrganizationContext }) {
  const unsubscribe = vi.fn();
  const identityGateway = {
    getCurrentIdentity: vi.fn().mockResolvedValue(identity),
    signIn: vi.fn().mockResolvedValue(identity),
    signOut: vi.fn().mockResolvedValue(undefined),
    onAuthChange: vi.fn().mockReturnValue(unsubscribe),
  } as unknown as IdentityGateway;
  const invoicePage: InvoicePage = {
    invoices: [],
    clients: [],
    hasMore: false,
  };
  const queryGateway = {
    loadWorkspace: vi.fn().mockResolvedValue(emptyWorkspace()),
    loadInvoicePage: vi.fn().mockResolvedValue(invoicePage),
    loadClientPage: vi.fn(),
    loadClientActivityPage: vi.fn(),
    loadTaxDocumentPage: vi.fn(),
    loadActivationFunnel: vi.fn(),
    loadCommercialWorkspace: vi.fn(),
    searchWorkspace: vi.fn().mockResolvedValue([]),
  } as unknown as WorkspaceQueryGateway;
  const organizationGateway = {
    current: vi.fn().mockResolvedValue(
      options?.organization ?? organizationFor(),
    ),
  };
  const subscriptionGateway: SubscriptionGateway = {
    current: vi.fn().mockResolvedValue(trialSubscription("PEN")),
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <SupabaseCobraClaroProvider
      identityGateway={identityGateway}
      queryGateway={queryGateway}
      commandGateway={{} as WorkspaceCommandGateway}
      apiClientGateway={{} as ApiClientGateway}
      subscriptionGateway={subscriptionGateway}
      organizationGateway={organizationGateway}
    >
      {children}
    </SupabaseCobraClaroProvider>
  );
  return {
    wrapper,
    identityGateway,
    queryGateway,
    organizationGateway,
    unsubscribe,
  };
}

describe("SupabaseCobraClaroProvider", () => {
  it("compone sesión, tenant, capacidades y paginación autoritativas", async () => {
    const harness = providerHarness();
    const { result, unmount } = renderHook(useCobraClaro, {
      wrapper: harness.wrapper,
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.runtime).toBe("supabase");
    expect(result.current.user?.id).toBe(identity.id);
    expect(result.current.enabledCapabilities).toEqual([
      "dashboard",
      "portfolio",
      "settings",
    ]);
    expect(harness.queryGateway.loadWorkspace).toHaveBeenCalledOnce();
    expect(harness.organizationGateway.current).toHaveBeenCalledWith(identity);

    await act(() =>
      result.current.loadInvoicePage({ search: "F001", status: "pending" }),
    );
    expect(harness.queryGateway.loadInvoicePage).toHaveBeenCalledWith({
      search: "F001",
      status: "pending",
    });
    expect(result.current.invoicePageLoading).toBe(false);
    expect(result.current.workspaceError).toBeNull();

    await act(() => result.current.logout());
    expect(harness.identityGateway.signOut).toHaveBeenCalledOnce();
    expect(result.current.user).toBeNull();

    unmount();
    expect(harness.unsubscribe).toHaveBeenCalledOnce();
  });

  it("falla cerrado cuando la identidad no coincide con el tenant", async () => {
    const harness = providerHarness({ organization: organizationFor("other-user") });
    const { result } = renderHook(useCobraClaro, { wrapper: harness.wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(result.current.workspaceError).toContain(
      "no corresponde a la sesión",
    );
  });
});
