// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardPriorityPanel } from "./DashboardPriorityPanel";

afterEach(cleanup);

describe("DashboardPriorityPanel", () => {
  it("calcula la proporción vencida y abre la operación", () => {
    const onOpenOperations = vi.fn();
    render(
      <DashboardPriorityPanel
        summary={{
          portfolio: 1000,
          openInvoiceCount: 5,
          overdueAmount: 350,
          recovered: 120,
          activePromiseAmount: 0,
          overdueInvoiceCount: 3,
          activePromiseCount: 0,
          averageCollectionDays: 22,
          recoveredThisMonth: 80,
          computedAt: "2026-08-02T12:00:00.000Z",
          currency: "PEN",
        }}
        onOpenOperations={onOpenOperations}
      />,
    );

    expect(screen.getByRole("progressbar")).toHaveProperty("ariaValueNow", "35");
    expect(screen.getByText("3 facturas vencidas necesitan atención")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Revisar prioridades/u }));
    expect(onOpenOperations).toHaveBeenCalledOnce();
  });

  it("distingue una cartera saludable de una prioridad crítica", () => {
    const base = {
      portfolio: 0,
      openInvoiceCount: 0,
      overdueAmount: 0,
      recovered: 0,
      activePromiseAmount: 0,
      overdueInvoiceCount: 0,
      activePromiseCount: 0,
      averageCollectionDays: 0,
      recoveredThisMonth: 0,
      computedAt: "2026-08-02T12:00:00.000Z",
      currency: "PEN" as const,
    };
    const { container, rerender } = render(
      <DashboardPriorityPanel summary={base} onOpenOperations={() => undefined} />,
    );
    expect(screen.getByText("Tu cartera está al día")).toBeTruthy();
    expect(container.querySelector(".dashboard-priority.healthy")).toBeTruthy();

    rerender(
      <DashboardPriorityPanel
        summary={{
          ...base,
          portfolio: 100,
          overdueAmount: 50,
          overdueInvoiceCount: 1,
        }}
        onOpenOperations={() => undefined}
      />,
    );
    expect(container.querySelector(".dashboard-priority.critical")).toBeTruthy();
  });
});
