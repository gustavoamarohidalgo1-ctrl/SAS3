// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextEvolutionCenter } from "./NextEvolutionCenter";

const state = vi.hoisted(() => ({ runtime: "supabase" as "supabase"|"local", load: vi.fn(), configure: vi.fn(), request: vi.fn(), decide: vi.fn(), strategicRequest: vi.fn(), strategicDecide: vi.fn() }));
vi.mock("../../application/providers/CobraClaroSlices",()=>({
  useCobraClaroSession:()=>({runtime:state.runtime,currency:"PEN",today:"2026-08-03",region:{countryCode:"PE",currency:"PEN",timezone:"America/Lima",retentionDays:2555,taxProvider:"sunat"}}),
  useCobraClaroOperations:()=>({loadNextEvolutionConsole:state.load,configureNextEvolution:state.configure,requestNextEvolution:state.request,decideNextEvolution:state.decide,requestStrategicOperation:state.strategicRequest,decideStrategicRequest:state.strategicDecide}),
}));

const data = { computedAt:"2026-08-03T12:00:00Z",executive:{overdueCount:2,overdueAmount:1500,openInvoices:3,openAlerts:1,pendingApprovals:1,openCases:1},
  approvals:[{id:"country-1",type:"country",label:"PE",status:"review",createdAt:"2026-08-03T12:00:00Z",requestedBy:"user-1"}],
  cases:[{id:"case-1",title:"Caso crítico",type:"promise_risk",status:"open",riskScore:80,events:1}],activations:[],
  recommendations:[{id:"recommend-1",entityType:"invoice",entityId:"invoice-1",type:"next_best_action",recommendation:{action:"human_review"},confidence:.7,status:"review",evidence:[{field:"daysOverdue"}]}],
  alerts:[{id:"alert-1",type:"sla_breach",severity:"high",title:"SLA vencido",detail:"Reasignar",status:"open",detectedAt:"2026-08-03T12:00:00Z"}],
  policies:[{id:"policy-1",key:"contact-safe",version:1,type:"contact",status:"draft",createdAt:"2026-08-03T12:00:00Z"}],quality:[],forecasts:[],fieldSync:[],
  incidents:[{id:"incident-1",type:"incident_room",severity:"critical",title:"Incidente",status:"open",events:1}],models:[],integrations:[],countries:[],profitability:[],accessibilityAudits:[] };

beforeEach(()=>{state.runtime="supabase";state.load.mockReset().mockResolvedValue(data);state.configure.mockReset().mockResolvedValue("config-1");state.request.mockReset().mockResolvedValue("request-1");state.decide.mockReset().mockResolvedValue(undefined);state.strategicRequest.mockReset().mockResolvedValue("simulation-1");state.strategicDecide.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("crypto",{randomUUID:vi.fn(()=>"next-test-command"),subtle:{digest:vi.fn(async()=>new Uint8Array(32).buffer)}});});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});

describe("NextEvolutionCenter",()=>{
  it("opera las veinte mejoras mediante autoridades remotas",async()=>{const user=userEvent.setup();render(<NextEvolutionCenter/>);
    await waitFor(()=>expect(document.querySelector(".next-executive-summary")?.textContent).toContain("1 aprobaciones"));
    await user.selectOptions(screen.getByLabelText("Proveedor"),"erp"); await user.click(screen.getByRole("button",{name:"Crear checklist de activación"}));
    await user.click(screen.getByRole("button",{name:"Aprobar"})); await user.click(screen.getByRole("button",{name:"Reconocer"}));
    await user.click(screen.getByRole("button",{name:"Añadir nota"})); await user.click(screen.getByRole("button",{name:"Añadir seguimiento"}));
    await user.click(screen.getByRole("button",{name:"Consultar cartera"})); await user.selectOptions(screen.getByLabelText("Política"),"credit");
    await user.click(screen.getByRole("button",{name:"Crear versión visual"})); await user.click(screen.getByRole("button",{name:/Simular y enviar/}));
    await user.click(screen.getByRole("button",{name:"Aceptar recomendación"})); await user.click(screen.getByRole("button",{name:"Proyectar liquidez 90 días"}));
    await user.click(screen.getByRole("button",{name:"Registrar sincronización offline"})); await user.click(screen.getByRole("button",{name:"Solicitar integración marketplace"}));
    await user.click(screen.getByRole("button",{name:"Versionar configuración país"})); await user.selectOptions(screen.getByLabelText("Revisión del modelo"),"fairness");
    await user.click(screen.getByRole("button",{name:"Solicitar revisión de modelo"})); await user.click(screen.getByRole("button",{name:"Auditar WCAG AAA"}));
    await waitFor(()=>expect(state.configure).toHaveBeenCalledWith("activation",expect.objectContaining({providerKey:"erp-sandbox",environment:"sandbox"})));
    expect(state.decide).toHaveBeenCalledWith("country","country-1","approve");
    expect(state.strategicRequest).toHaveBeenCalledWith("policy_simulation",expect.objectContaining({policyKey:"contact-safe"}),expect.any(String));
    expect(state.request).toHaveBeenCalledWith("policy_submission",{policyId:"policy-1",simulationId:"simulation-1"},expect.any(String));
    expect(state.request).toHaveBeenCalledWith("model_review",expect.objectContaining({reviewType:"fairness"}),expect.any(String));
    expect(state.request).toHaveBeenCalledWith("accessibility_audit",expect.objectContaining({standard:"wcag_2_2_aaa"}),expect.any(String));
  });
  it("oculta el control plane autoritativo en runtime local",()=>{state.runtime="local";const {container}=render(<NextEvolutionCenter/>);expect(container.innerHTML).toBe("");});
});
