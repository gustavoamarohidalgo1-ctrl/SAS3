// @vitest-environment jsdom

import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import { LocalCobraClaroProvider } from "./LocalCobraClaroProvider";
import { useCobraClaro, type CobraClaroStore } from "./CobraClaroContext";
import {
  useCobraClaroOperations,
  useCobraClaroPortfolio,
  useCobraClaroSession,
} from "./CobraClaroSlices";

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

describe("LocalCobraClaroProvider", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });
  afterEach(cleanup);

  it("compone sesión, cartera y persistencia detrás del contrato", async () => {
    const repository = new MemoryRepository();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <LocalCobraClaroProvider repository={repository}>
        {children}
      </LocalCobraClaroProvider>
    );
    const { result } = renderHook(useCobraClaro, { wrapper });

    expect(result.current.runtime).toBe("local");
    expect(result.current.user).toBeNull();
    expect(result.current.invoices.length).toBeGreaterThan(0);

    await act(() =>
      result.current.login("owner@example.test", "not-stored-locally"),
    );
    expect(result.current.user?.email).toBe("owner@example.test");

    const initialCount = result.current.invoices.length;
    await act(() =>
      result.current.createInvoice({
        number: "F001-PROVIDER",
        clientId: result.current.clients[0].id,
        dueAt: "2026-08-31",
        amount: 125.5,
        currency: "PEN",
      }),
    );
    expect(result.current.invoices).toHaveLength(initialCount + 1);
    expect(repository.value?.invoices[0].number).toBe("F001-PROVIDER");

    await act(() => result.current.logout());
    expect(result.current.user).toBeNull();
  });

  it("no fabrica capacidades autoritativas dentro del demo", async () => {
    const repository = new MemoryRepository();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <LocalCobraClaroProvider repository={repository}>
        {children}
      </LocalCobraClaroProvider>
    );
    const { result } = renderHook(useCobraClaro, { wrapper });

    await expect(result.current.createPortalLink("client-1")).rejects.toThrow(
      "runtime autoritativo",
    );
    await expect(result.current.beginTotpEnrollment("CobraClaro")).rejects
      .toThrow("runtime autoritativo");
    expect(await result.current.loadPrivacyWorkQueue()).toEqual({
      requests: [],
      incidents: [],
    });
    expect(vi.isMockFunction(repository.save)).toBe(false);
  });

  it("mantiene estables sesión y operaciones al cambiar solo la cartera", async () => {
    const repository = new MemoryRepository();
    const renders = { session: 0, portfolio: 0, operations: 0 };
    let latestStore: CobraClaroStore | null = null;
    function StoreSpy() {
      latestStore = useCobraClaro();
      return null;
    }
    function SessionProbe() {
      renders.session += 1;
      useCobraClaroSession();
      return null;
    }
    function PortfolioProbe() {
      renders.portfolio += 1;
      const { invoicePage } = useCobraClaroPortfolio();
      return (
        <span data-testid="page-size">{invoicePage?.invoices.length ?? 0}</span>
      );
    }
    function OperationsProbe() {
      renders.operations += 1;
      useCobraClaroOperations();
      return null;
    }
    // El mismo elemento atraviesa los renders: solo el contexto puede
    // provocar un render nuevo en cada sonda.
    const probes = (
      <>
        <StoreSpy />
        <SessionProbe />
        <PortfolioProbe />
        <OperationsProbe />
      </>
    );
    render(
      <LocalCobraClaroProvider repository={repository}>
        {probes}
      </LocalCobraClaroProvider>,
    );
    expect(renders).toEqual({ session: 1, portfolio: 1, operations: 1 });

    await act(async () => {
      await latestStore!.loadInvoicePage({ search: "", status: "all" });
    });

    expect(
      Number(screen.getByTestId("page-size").textContent),
    ).toBeGreaterThan(0);
    expect(renders.portfolio).toBe(2);
    expect(renders.session).toBe(1);
    expect(renders.operations).toBe(1);
  });
});
