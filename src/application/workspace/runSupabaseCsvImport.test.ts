import { describe, expect, it, vi } from "vitest";
import type { CoreWorkspaceCommandGateway } from
  "../../domain/contracts/WorkspaceGateway";
import type { OrganizationContext } from
  "../../domain/contracts/OrganizationGateway";
import type { Client } from "../../domain/models";
import { runSupabaseCsvImport } from "./runSupabaseCsvImport";

const client: Client = {
  id: "client-1",
  name: "Cliente Uno",
  ruc: "20500000001",
  contact: "Ana",
  phone: "999999999",
  creditLimit: 100000,
  creditCurrency: "PEN",
  salesperson: "Sin asignar",
  risk: "healthy",
};
const organization = {
  region: { currency: "PEN", timezone: "America/Lima" },
} as OrganizationContext;

function gateway() {
  return {
    importInvoices: vi.fn().mockResolvedValue(undefined),
    enqueuePortfolioImport: vi.fn().mockResolvedValue({
      jobId: "job-1", status: "queued", duplicate: false,
    }),
  } as unknown as CoreWorkspaceCommandGateway;
}

describe("runSupabaseCsvImport", () => {
  it("importa lotes pequeños inmediatamente", async () => {
    const commandGateway = gateway();
    const result = await runSupabaseCsvImport({
      csv: "ruc,factura,monto,emision,vencimiento\n" +
        "20500000001,F001-1,100,2026-07-01,2026-08-01",
      clients: [client],
      invoices: [],
      organization,
      commandGateway,
      createId: () => "id-1",
      today: "2026-07-29",
    });
    expect(result.imported).toBe(1);
    expect(result).not.toHaveProperty("queued");
    expect(commandGateway.importInvoices).toHaveBeenCalledOnce();
    expect(commandGateway.enqueuePortfolioImport).not.toHaveBeenCalled();
  });

  it("envía lotes grandes al worker sin marcarlos como importados", async () => {
    const commandGateway = gateway();
    const rows = Array.from({ length: 250 }, (_, index) =>
      `20500000001,F001-${index},1,2026-07-01,2026-08-01`
    );
    const result = await runSupabaseCsvImport({
      csv: ["ruc,factura,monto,emision,vencimiento", ...rows].join("\n"),
      clients: [client],
      invoices: [],
      organization,
      commandGateway,
      createId: () => crypto.randomUUID(),
      today: "2026-07-29",
    });
    expect(result).toMatchObject({
      imported: 0, queued: true, jobId: "job-1",
    });
    expect(commandGateway.enqueuePortfolioImport).toHaveBeenCalledWith(
      expect.objectContaining({
        fileName: "cartera-2026-07-29.csv",
        invoices: expect.arrayContaining([
          expect.objectContaining({ number: "F001-0" }),
        ]),
      }),
    );
    expect(commandGateway.importInvoices).not.toHaveBeenCalled();
  });

  it("no invoca comandos cuando el CSV no contiene filas válidas", async () => {
    const commandGateway = gateway();
    const result = await runSupabaseCsvImport({
      csv: "ruc,factura,monto,emision,vencimiento",
      clients: [client],
      invoices: [],
      organization,
      commandGateway,
      createId: () => "unused",
      today: "2026-07-29",
    });
    expect(result.errors).toHaveLength(1);
    expect(commandGateway.importInvoices).not.toHaveBeenCalled();
    expect(commandGateway.enqueuePortfolioImport).not.toHaveBeenCalled();
  });
});
