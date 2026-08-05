// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardCustomizer } from "./DashboardCustomizer";
import { defaultDashboardPreferences } from "../dashboardPreferences";

afterEach(cleanup);

describe("DashboardCustomizer", () => {
  it("actualiza y restaura las preferencias", () => {
    const onChange = vi.fn();
    render(<DashboardCustomizer value={defaultDashboardPreferences} onChange={onChange} />);
    fireEvent.click(screen.getByText("Personalizar resumen"));
    fireEvent.click(screen.getByLabelText("Modo compacto"));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ compact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Restaurar diseño" }));
    expect(onChange).toHaveBeenLastCalledWith(defaultDashboardPreferences);
  });

  it("ofrece presets ejecutivo y operativo", () => {
    const onChange = vi.fn();
    render(<DashboardCustomizer value={defaultDashboardPreferences} onChange={onChange} />);
    fireEvent.click(screen.getByText("Personalizar resumen"));
    fireEvent.click(screen.getByRole("button", { name: "Operativa" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({
      mode: "operational", compact: true, metricColumns: 3,
    }));
  });
});
