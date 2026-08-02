import type { OrganizationContext } from "../../domain/contracts/OrganizationGateway";
import type {
  CoreWorkspaceCommandGateway,
  WorkspaceData,
} from "../../domain/contracts/WorkspaceGateway";
import type { ImportResult, Invoice } from "../../domain/models";
import { importInvoicesCsv } from "../../services/csvImport";

export async function runSupabaseCsvImport({
  csv,
  clients,
  invoices,
  organization,
  commandGateway,
  createId,
  today,
}: {
  csv: string;
  clients: WorkspaceData["clients"];
  invoices: Invoice[];
  organization: OrganizationContext;
  commandGateway: CoreWorkspaceCommandGateway;
  createId: () => string;
  today: string;
}): Promise<ImportResult> {
  const parsed = importInvoicesCsv(
    csv, clients, invoices, organization.region.currency, createId,
  );
  if (parsed.invoices.length >= 250) {
    const queued = await commandGateway.enqueuePortfolioImport({
      commandId: createId(),
      currency: organization.region.currency,
      invoices: parsed.invoices,
      fileName: `cartera-${today}.csv`,
    });
    return {
      ...parsed.result,
      imported: 0,
      queued: true,
      jobId: queued.jobId,
    };
  }
  if (parsed.invoices.length) {
    await commandGateway.importInvoices({
      commandId: createId(),
      currency: organization.region.currency,
      invoices: parsed.invoices,
    });
  }
  return parsed.result;
}
