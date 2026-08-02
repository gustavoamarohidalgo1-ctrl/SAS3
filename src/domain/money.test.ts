import { describe, expect, it } from "vitest";
import {
  addAmounts,
  assertSameCurrency,
  normalizeAmount,
  toMinorUnits,
} from "./money";

describe("dinero regional", () => {
  it("suma decimales mediante unidades menores exactas", () => {
    expect(addAmounts([0.1, 0.2], "PEN")).toBe(0.3);
    expect(toMinorUnits(123.45, "PEN")).toBe(12_345);
  });

  it("respeta los decimales de cada moneda", () => {
    expect(normalizeAmount(10.6, "CLP")).toBe(11);
    expect(normalizeAmount(10.678, "MXN")).toBe(10.68);
  });

  it("rechaza mezcla de monedas y desbordamientos", () => {
    expect(() => assertSameCurrency("PEN", "USD")).toThrow(
      "Monedas incompatibles",
    );
    expect(() => toMinorUnits(Number.MAX_VALUE, "PEN")).toThrow(
      "precisión monetaria",
    );
  });
});
