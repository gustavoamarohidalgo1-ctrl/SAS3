// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnalyticsView } from "./AnalyticsView";

const state = vi.hoisted(() => ({
  subscriptionCost: 12900,
}));

vi.mock("../../application/providers/CobraClaroCapabilities", () => ({
  useAnalyticsCapability: () => ({
    portfolioSummary: {
      attributableRecovered: 25_800,
      portfolio: 100_000,
      overdueAmount: 10_000,
      openInvoiceCount: 12,
      activePromiseCount: 3,
      averageCollectionDays: 22,
      baselineCollectionDays: 30,
      collectionEffectiveness: 75,
      promiseKeptRate: 80,
      currency: "PEN",
      computedAt: "2026-08-02T12:00:00Z",
    },
    clientRiskSummary: { healthyClients: 8 },
    subscription: {
      monthlyPriceMinor: state.subscriptionCost,
      currencyFractionDigits: 2,
      planName: "Crecimiento",
    },
    region: { locale: "es-PE" },
    loadActivationFunnel: vi.fn().mockResolvedValue({
      entries: [{ day: "2026-08-01", event: "payment.registered", count: 2 }],
    }),
  }),
}));

afterEach(() => {
  cleanup();
  state.subscriptionCost = 12900;
});

describe("AnalyticsView", () => {
  it("explica retorno, riesgo y embudo sin afirmar causalidad", async () => {
    render(<AnalyticsView />);
    expect(screen.getByRole("heading", {
      name: "Recuperación con gestión atribuible",
    })).toBeTruthy();
    expect(screen.getByText(/equivale a 200×/u)).toBeTruthy();
    expect(screen.getByText("Cartera gestionada")).toBeTruthy();
    expect(screen.getByText("Clientes saludables")).toBeTruthy();
    expect((await screen.findAllByText("2")).length).toBeGreaterThan(0);
    expect(screen.getByText(/no implica causalidad/u)).toBeTruthy();
  });

  it("evita dividir entre cero en un plan gratuito", () => {
    state.subscriptionCost = 0;
    render(<AnalyticsView />);
    expect(screen.getByText(/equivale a 0×/u)).toBeTruthy();
  });
});
