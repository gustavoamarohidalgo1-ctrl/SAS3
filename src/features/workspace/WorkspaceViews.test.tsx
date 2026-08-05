// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CobraClaroStore } from "../../application/providers/CobraClaroContext";
import type { ViewName } from "../../app/view";
import { WorkspaceViews } from "./WorkspaceViews";

vi.mock("../analytics/AnalyticsView", () => ({ AnalyticsView: () => <div data-testid="analytics" /> }));
vi.mock("../automation/AutomationView", () => ({ AutomationView: () => <div data-testid="automation" /> }));
vi.mock("../clients/ClientsView", () => ({ ClientsView: () => <div data-testid="clients" /> }));
vi.mock("../commercial/CommercialView", () => ({ CommercialView: () => <div data-testid="commercial" /> }));
vi.mock("../dashboard/DashboardView", () => ({ DashboardView: () => <div data-testid="dashboard" /> }));
vi.mock("../invoicing/PortfolioView", () => ({ PortfolioView: () => <div data-testid="portfolio" /> }));
vi.mock("../messaging/MessagesView", () => ({ MessagesView: () => <div data-testid="messages" /> }));
vi.mock("../messaging/TemplateDraftPanel", () => ({ TemplateDraftPanel: () => <div data-testid="template" /> }));
vi.mock("../operations/OperationsView", () => ({ OperationsView: () => <div data-testid="operations" /> }));
vi.mock("../portal/CustomerPortalView", () => ({ CustomerPortalView: () => <div data-testid="portal" /> }));
vi.mock("../reconciliation/ReconciliationView", () => ({ ReconciliationView: () => <div data-testid="reconciliation" /> }));
vi.mock("../tax/TaxDocumentReviewPanel", () => ({ TaxDocumentReviewPanel: () => <div data-testid="tax" /> }));
vi.mock("../vision/VisionView", () => ({ VisionView: () => <div data-testid="vision" /> }));
vi.mock("../settings/SettingsView", () => ({
  SettingsView: ({ section }: { section: string }) => (
    <div data-testid="settings">{section}</div>
  ),
}));

const store = {
  clients: [],
  invoices: [],
  payments: [],
  promises: [],
  currency: "PEN",
  region: { locale: "es-PE", taxIdLabel: "RUC" },
  today: "2026-08-02",
  portfolioSummary: {},
  portfolioWindow: {},
  invoicePage: { items: [], hasMore: false },
  invoicePageLoading: false,
  collectionTasks: [],
  invoiceDisputes: [],
  weeklyValueReport: {},
  runtime: "local",
  loadInvoicePage: vi.fn(),
  loadClientPage: vi.fn(),
  loadClientActivityPage: vi.fn(),
} as unknown as CobraClaroStore;

const views: ViewName[] = [
  "dashboard",
  "portfolio",
  "clients",
  "commercial",
  "messages",
  "operations",
  "portal",
  "automation",
  "analytics",
  "vision",
  "settings",
];

afterEach(cleanup);

function workspaceView(view: ViewName, runtime: "local" | "supabase" = "local") {
  return (
    <WorkspaceViews
      view={view}
      routeStatus="matched"
      settingsSection="privacy"
      store={{ ...store, runtime } as CobraClaroStore}
      search=""
      status="all"
      onSearch={() => undefined}
      onStatus={() => undefined}
      onPayment={() => undefined}
      onPromise={() => undefined}
      onEvaluation={vi.fn().mockResolvedValue({})}
      onNavigate={() => undefined}
      onNavigateSettings={() => undefined}
      onReset={async () => undefined}
    />
  );
}

describe("WorkspaceViews", () => {
  it("carga cada capacidad como módulo aislado", async () => {
    for (const view of views) {
      render(workspaceView(view));
      expect(await screen.findByTestId(view)).toBeTruthy();
      cleanup();
    }
  });

  it("agrupa los paneles operativos y avisa cuando el portal es demo", async () => {
    render(workspaceView("operations"));
    expect(await screen.findByTestId("tax")).toBeTruthy();
    expect(screen.getByTestId("reconciliation")).toBeTruthy();
    cleanup();

    render(workspaceView("portal"));
    expect(await screen.findByText("Vista demostrativa.")).toBeTruthy();
    cleanup();

    render(workspaceView("portal", "supabase"));
    expect(await screen.findByTestId("portal")).toBeTruthy();
    expect(screen.queryByText("Vista demostrativa.")).toBeNull();
  });

  it("recupera una ruta no disponible", async () => {
    const onNavigate = vi.fn();
    render(
      <WorkspaceViews
        {...workspaceView("dashboard").props}
        routeStatus="disabled"
        onNavigate={onNavigate}
      />,
    );
    await screen.findByRole("alert");
    screen.getByRole("button", { name: "Ir a una página disponible" }).click();
    expect(onNavigate).toHaveBeenCalledWith("dashboard");
  });
});
