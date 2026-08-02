// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ActivationFunnel } from "../../domain/contracts/ActivationFunnelGateway";
import { I18nProvider } from "../../shared/i18n/I18nContext";
import { ActivationFunnelPanel } from "./ActivationFunnelPanel";

afterEach(cleanup);

const funnel: ActivationFunnel = {
  entries: [
    { day: "2026-07-30", event: "payment.registered", count: 2 },
    { day: "2026-07-31", event: "payment.registered", count: 1 },
    { day: "2026-07-31", event: "client.created", count: 4 },
  ],
};

describe("ActivationFunnelPanel", () => {
  it("muestra los totales por evento y la serie diaria", async () => {
    const loadFunnel = vi.fn().mockResolvedValue(funnel);
    render(<ActivationFunnelPanel loadFunnel={loadFunnel} locale="es-PE" />);

    expect(await screen.findByText("Pagos registrados")).toBeTruthy();
    const cards = await screen.findAllByText(/^(0|3|4)$/);
    expect(cards.some((card) => card.textContent === "3")).toBe(true);
    expect(loadFunnel).toHaveBeenCalledTimes(1);

    const rows = await screen.findAllByRole("row");
    expect(rows).toHaveLength(4);
    expect(screen.getAllByText("Clientes creados").length).toBeGreaterThan(0);
  });

  it("muestra un estado vacío amigable sin eventos", async () => {
    const loadFunnel = vi.fn().mockResolvedValue({ entries: [] });
    render(<ActivationFunnelPanel loadFunnel={loadFunnel} locale="es-PE" />);

    expect(
      await screen.findByText(/Aún no hay eventos de activación/),
    ).toBeTruthy();
    expect(screen.queryByRole("row")).toBeNull();
  });

  it("informa el error cuando la carga falla", async () => {
    const loadFunnel = vi.fn().mockRejectedValue(new Error("sin red"));
    render(<ActivationFunnelPanel loadFunnel={loadFunnel} locale="es-PE" />);

    expect(
      (await screen.findByRole("alert")).textContent,
    ).toContain("No se pudo cargar el embudo de activación.");
  });

  it("renderiza el catálogo en inglés con el provider en locale en", async () => {
    const loadFunnel = vi.fn().mockResolvedValue(funnel);
    render(
      <I18nProvider locale="en">
        <ActivationFunnelPanel loadFunnel={loadFunnel} locale="es-PE" />
      </I18nProvider>,
    );

    expect(await screen.findByText("Payments registered")).toBeTruthy();
    expect(screen.getAllByText("Clients created").length).toBeGreaterThan(0);
    expect(screen.getByText("First value actions, last 30 days")).toBeTruthy();
  });
});
