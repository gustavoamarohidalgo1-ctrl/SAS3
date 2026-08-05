// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useState } from "react";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import type { InvoiceFilter } from "./InvoiceTable";
import { LocalCobraClaroProvider } from "../../application/providers/LocalCobraClaroProvider";
import { useCobraClaro } from "../../application/providers/CobraClaroContext";
import { PortfolioView } from "./PortfolioView";

afterEach(cleanup);

class MemoryRepository implements CobraClaroRepository {
  value: CobraClaroSnapshot | null = null;
  load() {
    return this.value;
  }
  save(snapshot: CobraClaroSnapshot) {
    this.value = structuredClone(snapshot);
  }
  clear() {
    this.value = null;
  }
}

const noop = () => undefined;

function PortfolioHarness() {
  const store = useCobraClaro();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<InvoiceFilter>("all");
  return (
    <PortfolioView
      clients={store.clients}
      invoices={store.invoices}
      payments={store.payments}
      promises={store.promises}
      currency={store.currency}
      today={store.today}
      locale={store.region.locale}
      taxIdLabel={store.region.taxIdLabel}
      search={search}
      status={status}
      onSearch={setSearch}
      onStatus={setStatus}
      onPayment={noop}
      onPromise={noop}
      portfolioSummary={store.portfolioSummary}
      portfolioWindow={store.portfolioWindow}
      invoicePage={store.invoicePage}
      invoicePageLoading={store.invoicePageLoading}
      loadInvoicePage={store.loadInvoicePage}
    />
  );
}

function renderPortfolio() {
  return render(
    <LocalCobraClaroProvider repository={new MemoryRepository()}>
      <PortfolioHarness />
    </LocalCobraClaroProvider>,
  );
}

describe("PortfolioView", () => {
  it("renderiza la cartera completa con las facturas de la semilla demo", () => {
    renderPortfolio();
    expect(
      screen.getByRole("heading", { name: "Cartera completa" }),
    ).toBeTruthy();
    expect(screen.getByText("F001-00861")).toBeTruthy();
    expect(
      screen.getAllByText("Distribuciones El Sol").length,
    ).toBeGreaterThan(0);
  });

  it("resume los indicadores de cartera del provider local", async () => {
    renderPortfolio();
    expect(screen.getByText("Por cobrar")).toBeTruthy();
    expect(screen.getByText("Vencido")).toBeTruthy();
    expect(screen.getByRole("progressbar", {
      name: "Índice de salud de cartera",
    })).toBeTruthy();
    expect(await screen.findByText(/página 1/)).toBeTruthy();
  });
});
