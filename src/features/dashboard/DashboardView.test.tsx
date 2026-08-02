// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useState } from "react";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import type { InvoiceFilter } from "../invoicing/InvoiceTable";
import { LocalCobraClaroProvider } from "../../application/providers/LocalCobraClaroProvider";
import { useCobraClaro } from "../../application/providers/CobraClaroContext";
import { DashboardView } from "./DashboardView";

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

function DashboardHarness() {
  const store = useCobraClaro();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<InvoiceFilter>("all");
  return (
    <DashboardView
      clients={store.clients}
      invoices={store.invoices}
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
      onOpenOperations={noop}
      onEvaluation={store.addEvaluation}
      portfolioSummary={store.portfolioSummary}
      portfolioWindow={store.portfolioWindow}
      collectionTasks={store.collectionTasks}
      invoiceDisputes={store.invoiceDisputes}
      weeklyValueReport={store.weeklyValueReport}
    />
  );
}

function renderDashboard() {
  return render(
    <LocalCobraClaroProvider repository={new MemoryRepository()}>
      <DashboardHarness />
    </LocalCobraClaroProvider>,
  );
}

describe("DashboardView", () => {
  it("renderiza el panel principal con el provider local sin explotar", () => {
    renderDashboard();
    expect(screen.getByText("Antigüedad de saldos")).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Facturas por gestionar" }),
    ).toBeTruthy();
  });

  it("muestra la cartera de la semilla demo", () => {
    renderDashboard();
    expect(screen.getByText("F001-00842")).toBeTruthy();
    expect(
      screen.getAllByText("Comercial San Martín").length,
    ).toBeGreaterThan(0);
  });
});
