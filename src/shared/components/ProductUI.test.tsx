// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { Activity } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { ProductSectionHeading, ProductSegmentedControl, ProductState } from "./ProductUI";

describe("ProductUI", () => {
  it("expone jerarquía semántica en encabezados y estados", () => {
    render(<><ProductSectionHeading eyebrow="Indicadores" title="Pulso" icon={Activity} />
      <ProductState icon={Activity} title="Sin datos" detail="Importa una cartera." /></>);
    expect(screen.getByRole("heading", { name: "Pulso" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("Sin datos");
  });

  it("permite elegir una variante con teclado o puntero", async () => {
    const onChange = vi.fn();
    render(<ProductSegmentedControl label="Vista" value="one"
      options={[{ value: "one", label: "Uno" }, { value: "two", label: "Dos" }]}
      onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Dos" }));
    expect(onChange).toHaveBeenCalledWith("two");
  });
});
