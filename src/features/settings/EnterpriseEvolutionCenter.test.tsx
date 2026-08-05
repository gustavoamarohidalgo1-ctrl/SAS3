// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EnterpriseEvolutionCenter } from "./EnterpriseEvolutionCenter";

const state = vi.hoisted(() => ({
  runtime: "supabase" as "supabase" | "local",
  load: vi.fn(), configure: vi.fn(), request: vi.fn(), transition: vi.fn(), decide: vi.fn(),
}));
vi.mock("../../application/providers/CobraClaroSlices", () => ({
  useCobraClaroSession: () => ({ runtime: state.runtime, currency: "PEN" }),
  useCobraClaroPortfolio: () => ({ invoices: [{ id: "invoice-1", currency: "PEN" }] }),
  useCobraClaroOperations: () => ({
    loadEnterpriseEvolutionConsole: state.load,
    configureEnterpriseCapability: state.configure,
    requestEnterpriseOperation: state.request,
    transitionBulkOperation: state.transition,
    decideEnterpriseRequest: state.decide,
  }),
}));

const consoleData = {
  computedAt: "2026-08-03T12:00:00Z", roleWorkspaces: [],
  bulkOperations: [{ id:"bulk-1",operationType:"schedule_contact",targetType:"invoice",previewCount:3,
    previewAmount:900,status:"submitted",createdAt:"2026-08-03T12:00:00Z" }],
  contactGuardrails: { maxContacts:4,cooldownHours:48,quietStart:"20:00",quietEnd:"08:00",
    respectDisputes:true,respectVulnerability:true,preferredChannelLearning:true },
  unidentifiedPayments: [], adjustments: [], identityConnections: [], accessPolicies: [], exports: [],
  archives: [], extensions: [], webhooks: [], metrics: [], journeys: [], intelligence: [],
};

beforeEach(() => {
  state.runtime="supabase"; state.load.mockReset().mockResolvedValue(consoleData);
  state.configure.mockReset().mockResolvedValue("config-1");
  state.request.mockReset().mockResolvedValue("bulk-1"); state.transition.mockReset().mockResolvedValue(undefined);
  state.decide.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("crypto", { randomUUID: vi.fn(() => "enterprise-test-command") });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("EnterpriseEvolutionCenter", () => {
  it("conecta guardas, operaciones masivas e identidad a la autoridad remota", async () => {
    const user=userEvent.setup(); render(<EnterpriseEvolutionCenter />);
    expect(await screen.findByText("3 objetivos")).toBeTruthy();
    await user.click(screen.getByRole("button",{name:"Aplicar guardas de contacto"}));
    await waitFor(() => expect(state.configure).toHaveBeenCalledWith("contact_guardrails",
      expect.objectContaining({ maxContacts:4,respectDisputes:true,respectVulnerability:true })));
    await user.click(screen.getByRole("button",{name:"Previsualizar y enviar"}));
    await waitFor(() => expect(state.request).toHaveBeenCalledWith("bulk",
      expect.objectContaining({ operationType:"schedule_contact",filter:{status:"pending",overdueOnly:true} }),expect.stringContaining("bulk-")));
    expect(state.transition).toHaveBeenCalledWith("bulk-1","submit");
    await user.click(screen.getByRole("button",{name:"Registrar identidad empresarial"}));
    await waitFor(() => expect(state.configure).toHaveBeenCalledWith("identity_connection",
      expect.objectContaining({ providerType:"oidc",provisioningMode:"scim" })));
  });

  it("no presenta controles autoritativos en el runtime local", () => {
    state.runtime="local"; const { container }=render(<EnterpriseEvolutionCenter />);
    expect(container.innerHTML).toBe("");
  });
});
