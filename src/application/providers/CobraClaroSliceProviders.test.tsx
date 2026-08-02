// @vitest-environment jsdom

/* eslint-disable react-hooks/immutability --
   las sondas cuentan renders mutando un contador externo a propósito. */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ReactNode } from "react";
import { CobraClaroContext, type CobraClaroStore } from "./CobraClaroContext";
import { CobraClaroSliceProviders } from "./CobraClaroSliceProviders";
import {
  useCobraClaroOperations,
  useCobraClaroPortfolio,
  useCobraClaroSession,
} from "./CobraClaroSlices";

afterEach(cleanup);

function storeWith(overrides: Record<string, unknown>): CobraClaroStore {
  return {
    user: null,
    runtime: "local",
    invoices: [],
    ...overrides,
  } as unknown as CobraClaroStore;
}

function Harness({
  store,
  children,
}: {
  store: CobraClaroStore;
  children: ReactNode;
}) {
  return (
    <CobraClaroContext.Provider value={store}>
      <CobraClaroSliceProviders>{children}</CobraClaroSliceProviders>
    </CobraClaroContext.Provider>
  );
}

describe("CobraClaroSliceProviders", () => {
  it("no vuelve a renderizar una porción que no cambió", () => {
    const renders = { session: 0, portfolio: 0 };
    function SessionProbe() {
      renders.session += 1;
      const { runtime } = useCobraClaroSession();
      return <span data-testid="runtime">{runtime}</span>;
    }
    function PortfolioProbe() {
      renders.portfolio += 1;
      const { invoices } = useCobraClaroPortfolio();
      return <span data-testid="invoice-count">{invoices.length}</span>;
    }
    // El mismo elemento se reutiliza entre renders: solo el contexto puede
    // provocar un render nuevo, como ocurre bajo los providers reales.
    const probes = (
      <>
        <SessionProbe />
        <PortfolioProbe />
      </>
    );

    const base = storeWith({});
    const { rerender } = render(<Harness store={base}>{probes}</Harness>);
    expect(renders).toEqual({ session: 1, portfolio: 1 });

    const updated = {
      ...base,
      invoices: [{ id: "F001-1" }],
    } as unknown as CobraClaroStore;
    rerender(<Harness store={updated}>{probes}</Harness>);

    expect(screen.getByTestId("invoice-count").textContent).toBe("1");
    expect(renders.portfolio).toBe(2);
    expect(renders.session).toBe(1);
  });

  it("propaga un cambio de sesión solo a los consumidores de sesión", () => {
    const renders = { session: 0, portfolio: 0 };
    function SessionProbe() {
      renders.session += 1;
      const { runtime } = useCobraClaroSession();
      return <span data-testid="runtime">{runtime}</span>;
    }
    function PortfolioProbe() {
      renders.portfolio += 1;
      const { invoices } = useCobraClaroPortfolio();
      return <span data-testid="invoice-count">{invoices.length}</span>;
    }
    const probes = (
      <>
        <SessionProbe />
        <PortfolioProbe />
      </>
    );

    const base = storeWith({});
    const { rerender } = render(<Harness store={base}>{probes}</Harness>);
    const updated = { ...base, runtime: "supabase" } as CobraClaroStore;
    rerender(<Harness store={updated}>{probes}</Harness>);

    expect(screen.getByTestId("runtime").textContent).toBe("supabase");
    expect(renders.session).toBe(2);
    expect(renders.portfolio).toBe(1);
  });

  it("aísla cartera y operaciones en ambas direcciones", () => {
    const renders = { portfolio: 0, operations: 0 };
    function PortfolioProbe() {
      renders.portfolio += 1;
      const { invoices } = useCobraClaroPortfolio();
      return <span data-testid="invoice-count">{invoices.length}</span>;
    }
    function OperationsProbe() {
      renders.operations += 1;
      const { collectionTasks } = useCobraClaroOperations();
      return <span data-testid="task-count">{collectionTasks.length}</span>;
    }
    const probes = (
      <>
        <PortfolioProbe />
        <OperationsProbe />
      </>
    );

    const base = storeWith({ collectionTasks: [] });
    const { rerender } = render(<Harness store={base}>{probes}</Harness>);
    expect(renders).toEqual({ portfolio: 1, operations: 1 });

    const withInvoices = {
      ...base,
      invoices: [{ id: "F001-1" }],
    } as unknown as CobraClaroStore;
    rerender(<Harness store={withInvoices}>{probes}</Harness>);
    expect(renders.portfolio).toBe(2);
    expect(renders.operations).toBe(1);

    const withTasks = {
      ...withInvoices,
      collectionTasks: [{ id: "task-1" }],
    } as unknown as CobraClaroStore;
    rerender(<Harness store={withTasks}>{probes}</Harness>);
    expect(screen.getByTestId("task-count").textContent).toBe("1");
    expect(renders.operations).toBe(2);
    expect(renders.portfolio).toBe(2);
  });

  it("exige el provider como el hook del store completo", () => {
    function Probe() {
      useCobraClaroSession();
      return null;
    }
    expect(() => render(<Probe />)).toThrow(
      "useCobraClaroSession requiere CobraClaroProvider.",
    );
  });
});
