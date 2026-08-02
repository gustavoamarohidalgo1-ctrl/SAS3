// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import { LocalCobraClaroProvider } from "../../application/providers/LocalCobraClaroProvider";
import { AppRouter } from "../../app/router";
import { CommercialView } from "./CommercialView";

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

function renderCommercial() {
  return render(
    <AppRouter>
      <LocalCobraClaroProvider repository={new MemoryRepository()}>
        <CommercialView />
      </LocalCobraClaroProvider>
    </AppRouter>,
  );
}

describe("CommercialView", () => {
  it("renderiza el centro comercial con los paneles operativos del runtime local", () => {
    renderCommercial();
    expect(
      screen.getByRole("heading", { name: "Encuentra cualquier operación" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Control comercial" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Responsable por cliente" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Alertas operativas" }),
    ).toBeTruthy();
    expect(screen.getByText("Sin alertas pendientes.")).toBeTruthy();
    expect(screen.getByText("Aún no hay pedidos asignados.")).toBeTruthy();
    expect(screen.getByText("Sin sugerencias nuevas.")).toBeTruthy();
  });

  it("ofrece los clientes demo pero deshabilita las acciones fuera de supabase", () => {
    renderCommercial();
    expect(
      screen.getAllByRole("option", { name: "Comercial San Martín" }).length,
    ).toBeGreaterThan(0);
    const submit = screen.getByRole("button", { name: "Registrar pedido" });
    expect(submit).toHaveProperty("disabled", true);
    const assignment = screen.getByRole("button", { name: "Guardar asignación" });
    expect(assignment).toHaveProperty("disabled", true);
  });

  it("encuentra un cliente de la semilla demo desde la búsqueda global", async () => {
    renderCommercial();
    fireEvent.change(
      screen.getByPlaceholderText("Cliente, RUC, factura, pedido o auditoría…"),
      { target: { value: "san martín" } },
    );
    const results = await screen.findAllByText(
      "Comercial San Martín",
      undefined,
      { timeout: 3000 },
    );
    expect(results.length).toBeGreaterThan(0);
  });
});
