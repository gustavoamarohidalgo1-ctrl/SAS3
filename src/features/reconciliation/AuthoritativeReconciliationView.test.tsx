// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import { LocalCobraClaroProvider } from "../../application/providers/LocalCobraClaroProvider";
import { AuthoritativeReconciliationView } from "./AuthoritativeReconciliationView";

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

describe("AuthoritativeReconciliationView", () => {
  it("muestra el estado vacío porque la semilla demo no tiene movimientos bancarios", () => {
    render(
      <LocalCobraClaroProvider repository={new MemoryRepository()}>
        <AuthoritativeReconciliationView />
      </LocalCobraClaroProvider>,
    );
    expect(
      screen.getByRole("heading", { name: "0 movimientos requieren revisión" }),
    ).toBeTruthy();
    expect(screen.getByText("Conciliación al día")).toBeTruthy();
    expect(
      screen.getByText(
        "Sincroniza o actualiza para consultar nuevos movimientos.",
      ),
    ).toBeTruthy();
  });
});
