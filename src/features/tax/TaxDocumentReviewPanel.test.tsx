// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type {
  CobraClaroRepository,
  CobraClaroSnapshot,
} from "../../domain/contracts/CobraClaroRepository";
import { LocalCobraClaroProvider } from "../../application/providers/LocalCobraClaroProvider";
import { TaxDocumentReviewPanel } from "./TaxDocumentReviewPanel";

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

function renderTaxPanel() {
  return render(
    <LocalCobraClaroProvider repository={new MemoryRepository()}>
      <TaxDocumentReviewPanel />
    </LocalCobraClaroProvider>,
  );
}

describe("TaxDocumentReviewPanel", () => {
  it("muestra la bandeja vacía del runtime local sin documentos pendientes", async () => {
    renderTaxPanel();
    expect(
      screen.getByRole("heading", { name: "0 documentos requieren revisión" }),
    ).toBeTruthy();
    expect(screen.getByText("tax-pe-v1")).toBeTruthy();
    expect(await screen.findByText("Bandeja al día")).toBeTruthy();
    expect(
      screen.queryByRole("navigation", { name: "Paginación tributaria" }),
    ).toBeNull();
  });

  it("actualiza la bandeja local sin errores al pulsar Actualizar", async () => {
    renderTaxPanel();
    expect(await screen.findByText("Bandeja al día")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Actualizar bandeja tributaria" }),
    );
    expect(await screen.findByText("Bandeja al día")).toBeTruthy();
    expect(document.querySelector(".tax-review-error")).toBeNull();
  });
});
