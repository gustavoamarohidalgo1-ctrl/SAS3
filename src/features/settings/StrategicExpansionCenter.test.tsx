// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StrategicExpansionCenter } from "./StrategicExpansionCenter";

const state = vi.hoisted(() => ({
  runtime: "supabase" as "supabase" | "local", load: vi.fn(), configure: vi.fn(), request: vi.fn(), decide: vi.fn(),
}));
vi.mock("../../application/providers/CobraClaroSlices", () => ({
  useCobraClaroSession: () => ({ runtime: state.runtime, today: "2026-08-03", currency: "PEN" }),
  useCobraClaroPortfolio: () => ({ clients: [{ id: "client-1", name: "Cliente Uno" }] }),
  useCobraClaroOperations: () => ({ loadStrategicExpansionConsole: state.load,
    configureStrategicCapability: state.configure, requestStrategicOperation: state.request,
    decideStrategicRequest: state.decide }),
}));

const consoleData = {
  computedAt: "2026-08-03T12:00:00Z", cases: [], relationships: [], visits: [], connectors: [], communications: [],
  financial: [{ id: "finance-1", type: "treasury_exposure", entityType: "client", amount: 1000, currency: "PEN", status: "pending", createdAt: "2026-08-03T12:00:00Z" }],
  intelligence: [], simulations: [], privacyControls: [], securityOperations: [], workforcePlans: [], productRecords: [],
  accessibility: { mode: "aaa", fontScale: 115, highContrast: true, reducedMotion: true, enhancedFocus: true,
    dyslexiaFriendly: false, screenReaderOptimization: true },
};

beforeEach(() => {
  state.runtime = "supabase"; state.load.mockReset().mockResolvedValue(consoleData);
  state.configure.mockReset().mockResolvedValue("config-1"); state.request.mockReset().mockResolvedValue("request-1");
  state.decide.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("crypto", { randomUUID: vi.fn(() => "strategic-test-command"), subtle: {
    digest: vi.fn(async () => new Uint8Array(32).buffer),
  } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.documentElement.removeAttribute("data-accessibility"); document.documentElement.style.fontSize = ""; });

describe("StrategicExpansionCenter", () => {
  it("conecta casos, finanzas y AAA con la autoridad remota", async () => {
    const user = userEvent.setup(); render(<StrategicExpansionCenter />);
    await waitFor(() => expect(document.querySelector(".strategic-summary")?.textContent).toContain("1 estrategias financieras"));
    await waitFor(() => expect(document.documentElement.dataset.accessibility).toBe("aaa"));
    expect(document.documentElement.style.fontSize).toBe("115%");
    await user.click(screen.getByRole("button", { name: "Crear caso de riesgo" }));
    await waitFor(() => expect(state.configure).toHaveBeenCalledWith("case", expect.objectContaining({ caseType: "promise_risk", clientId: "client-1", riskScore: 72 })));
    await user.click(screen.getByRole("button", { name: "Solicitar revisión financiera" }));
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("financial_strategy", expect.objectContaining({ recordType: "treasury_exposure", currency: "PEN" }), expect.stringContaining("financial-")));
    await user.click(screen.getByRole("button", { name: "Aprobar" }));
    expect(state.decide).toHaveBeenCalledWith("financial", "finance-1", "approve");
    await user.click(screen.getByRole("button", { name: "Activar perfil AAA" }));
    await waitFor(() => expect(state.configure).toHaveBeenCalledWith("accessibility", expect.objectContaining({ mode: "aaa", highContrast: true, reducedMotion: true })));
    await user.click(screen.getByRole("button", { name: "Programar visita" }));
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("field_visit", expect.objectContaining({ clientId: "client-1" }), expect.any(String)));
    await user.click(screen.getByRole("button", { name: "Proponer relación" }));
    await waitFor(() => expect(state.configure).toHaveBeenCalledWith("relationship", expect.objectContaining({ relationType: "represents", confidence: 0.8 })));
    await user.selectOptions(screen.getByLabelText("Conector"), "email");
    await user.click(screen.getByRole("button", { name: "Registrar referencia sandbox" }));
    await waitFor(() => expect(state.configure).toHaveBeenCalledWith("communication_connector", expect.objectContaining({ connectorType: "email" })));
    await user.click(screen.getByRole("button", { name: "Simular política / gemelo" }));
    await user.selectOptions(screen.getByLabelText("Control"), "dynamic_masking");
    await user.click(screen.getByRole("button", { name: "Solicitar control" }));
    await user.selectOptions(screen.getByLabelText("Seguridad"), "vulnerability");
    await user.click(screen.getByRole("button", { name: "Abrir operación SecOps" }));
    await user.selectOptions(screen.getByLabelText("Plan de personal"), "routing");
    await user.click(screen.getByRole("button", { name: "Guardar plan" }));
    await user.selectOptions(screen.getByLabelText("Evolución de producto"), "release_comparison");
    await user.click(screen.getByRole("button", { name: "Registrar evolución" }));
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("security_operation", expect.objectContaining({ recordType: "vulnerability" }), expect.any(String)));
    expect(state.configure).toHaveBeenCalledWith("workforce_plan", expect.objectContaining({ planType: "routing" }));
    expect(state.configure).toHaveBeenCalledWith("product_record", expect.objectContaining({ recordType: "release_comparison" }));
  });

  it("no muestra controles conectados en modo local", () => {
    state.runtime = "local"; const { container } = render(<StrategicExpansionCenter />);
    expect(container.innerHTML).toBe("");
  });
});
