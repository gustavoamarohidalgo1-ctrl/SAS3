import { describe, expect, it, vi } from "vitest";
import type { ApiClientGateway } from "../../domain/contracts/ApiClientGateway";
import type {
  WorkspaceCommandGateway,
  WorkspaceData,
} from "../../domain/contracts/WorkspaceGateway";
import type { CurrentUser, Invoice } from "../../domain/models";
import type { OrganizationContext } from "../../domain/contracts/OrganizationGateway";
import {
  createSupabaseWorkspaceActions,
  type SupabaseWorkspaceActionDependencies,
} from "./createSupabaseWorkspaceActions";

const owner: CurrentUser = {
  id: "user-owner",
  name: "Owner",
  email: "owner@example.test",
  role: "owner",
  organizationName: "Canary",
};
const client = {
  id: "client-1",
  name: "Cliente",
  ruc: "20111111111",
  contact: "Ana",
  phone: "999999999",
  creditLimit: 10000,
  creditCurrency: "PEN" as const,
  salesperson: "Owner",
  risk: "healthy" as const,
};
const invoice: Invoice = {
  id: "invoice-1",
  number: "F001-1",
  clientId: client.id,
  issuedAt: "2026-07-01",
  dueAt: "2026-07-31",
  amount: 1000,
  outstandingAmount: 1000,
  currency: "PEN",
  status: "pending",
};
const workspace: WorkspaceData = {
  clients: [client],
  snapshot: {
    invoices: [invoice],
    payments: [],
    promises: [],
    evaluations: [],
    processedCommands: [],
    outbox: [],
  },
  portfolioSummary: {
    currency: "PEN",
    openInvoiceCount: 1,
    portfolio: 1000,
    overdueInvoiceCount: 0,
    overdueAmount: 0,
    recovered: 0,
    recoveredThisMonth: 0,
    activePromiseCount: 0,
    activePromiseAmount: 0,
    averageCollectionDays: 0,
    computedAt: "2026-07-27T00:00:00.000Z",
  },
  clientRiskSummary: {
    totalClients: 1,
    healthyClients: 1,
    watchClients: 0,
    criticalClients: 0,
    computedAt: "2026-07-27T00:00:00.000Z",
  },
  portfolioWindow: {
    openLimit: 500,
    recentPaidLimit: 100,
    openTruncated: false,
    recentPaidTruncated: false,
  },
  weeklyValueReport: {
    windowStart: "2026-07-21",
    windowEnd: "2026-07-27",
    recoveredAmount: 0,
    paidInvoiceCount: 0,
    keptPromises: 0,
    brokenPromises: 0,
    completedTasks: 0,
  },
  salesOrders: [],
  notifications: [],
  secureDocuments: [],
  administrativeAudit: [],
  importJobs: [],
  messageTemplateDrafts: [],
  taxDocuments: [],
  bankMovements: [],
  collectionTasks: [],
  invoiceDisputes: [],
  collectionRules: [],
  messageEvents: [],
  messageTemplates: [],
  whatsappConnected: false,
  operationsWindow: {
    pendingTaskCount: 0,
    openDisputeCount: 0,
    tasksTruncated: false,
    disputesTruncated: false,
  },
};
const organization: OrganizationContext = {
  user: owner,
  region: {
    countryCode: "PE",
    currency: "PEN",
    timezone: "America/Lima",
    locale: "es-PE",
    taxIdLabel: "RUC",
    taxProvider: "tax-pe-v1",
    dataRegion: "south-america-west",
    retentionDays: 2555,
  },
  memberCount: 1,
  teamMembers: [],
};

function commandGateway(): WorkspaceCommandGateway {
  return {
    createInvoice: vi.fn().mockResolvedValue(undefined),
    registerPayment: vi.fn().mockResolvedValue(undefined),
    registerBulkPayment: vi.fn().mockResolvedValue(undefined),
    registerPromise: vi.fn().mockResolvedValue(undefined),
    recordEvaluation: vi.fn().mockResolvedValue({
      evaluationId: "evaluation-1",
      clientId: client.id,
      requestedAmount: 100,
      availableCredit: 9000,
      currency: "PEN",
      risk: "healthy",
      decision: "approved",
      rationale: "Dentro del límite.",
    }),
    importInvoices: vi.fn().mockResolvedValue(undefined),
    enqueuePortfolioImport: vi.fn().mockResolvedValue({
      jobId: "import-job-1",
      status: "queued",
      duplicate: false,
    }),
    enqueueTaxSync: vi.fn().mockResolvedValue({
      jobId: "tax-job-1",
      status: "queued",
      duplicate: false,
    }),
    reviewTaxDocument: vi.fn().mockResolvedValue({
      stagedDocumentId: "tax-1",
      status: "rejected",
    }),
    enqueueBankSync: vi.fn().mockResolvedValue({
      jobId: "bank-job-1",
      status: "queued",
      duplicate: false,
    }),
    reviewBankMovement: vi.fn().mockResolvedValue({
      movementId: "movement-1",
      status: "ignored",
    }),
    completeCollectionTask: vi.fn().mockResolvedValue(undefined),
    createInvoiceDispute: vi.fn().mockResolvedValue(undefined),
    updateInvoiceDispute: vi.fn().mockResolvedValue(undefined),
    saveCollectionRule: vi.fn().mockResolvedValue(undefined),
    saveClient: vi.fn().mockResolvedValue(undefined),
    archiveClient: vi.fn().mockResolvedValue(undefined),
    recordWhatsappConsent: vi.fn().mockResolvedValue(undefined),
    createSalesOrder: vi.fn().mockResolvedValue(undefined),
    reviewSalesOrder: vi.fn().mockResolvedValue(undefined),
    transitionSalesOrder: vi.fn().mockResolvedValue(undefined),
    assignClientSalesperson: vi.fn().mockResolvedValue(undefined),
    saveMessageTemplateDraft: vi.fn().mockResolvedValue(undefined),
    submitMessageTemplate: vi.fn().mockResolvedValue(undefined),
    setNotificationState: vi.fn().mockResolvedValue(undefined),
    cancelPortfolioImport: vi.fn().mockResolvedValue(undefined),
    requestSecureDocument: vi.fn().mockResolvedValue(undefined),
    downloadSecureDocument: vi.fn().mockResolvedValue({
      url: "https://example.test/signed",
      fileName: "document.pdf",
      checksumSha256: "a".repeat(64),
      expiresAt: "2026-08-01T00:00:00Z",
    }),
    inviteMember: vi.fn().mockResolvedValue(undefined),
    updateMemberRole: vi.fn().mockResolvedValue(undefined),
    sendWhatsappMessage: vi.fn().mockResolvedValue(undefined),
    createPortalLink: vi.fn().mockResolvedValue("opaque-token"),
    cancelInvoice: vi.fn().mockResolvedValue(undefined),
    createPrivacyRequest: vi.fn().mockResolvedValue(undefined),
    createPrivacyIncident: vi.fn().mockResolvedValue(undefined),
    loadPrivacyWorkQueue: vi.fn().mockResolvedValue({
      requests: [],
      incidents: [],
    }),
    updatePrivacyRequest: vi.fn().mockResolvedValue(undefined),
    updatePrivacyIncident: vi.fn().mockResolvedValue(undefined),
  };
}

function apiClientGateway(): ApiClientGateway {
  return {
    list: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue({
      id: "api-1",
      keyPrefix: "cc_live_123456789abc",
      apiKey: "secret",
      revealedAt: "2026-07-27T12:00:00.000Z",
    }),
    rotate: vi.fn(),
    revoke: vi.fn(),
  };
}

function dependencies(
  overrides: Partial<SupabaseWorkspaceActionDependencies> = {},
) {
  let sequence = 0;
  return {
    commandGateway: commandGateway(),
    apiClientGateway: apiClientGateway(),
    user: owner,
    organization,
    workspace,
    invoices: [invoice],
    clients: [client],
    createId: () => `command-${++sequence}`,
    now: () => new Date("2026-07-27T12:00:00.000Z"),
    todayForTimeZone: vi.fn().mockReturnValue("2026-07-27"),
    ...overrides,
  } satisfies SupabaseWorkspaceActionDependencies;
}

describe("acciones del workspace Supabase", () => {
  it("construye comandos deterministas sin depender de React ni Supabase", async () => {
    const deps = dependencies();
    const actions = createSupabaseWorkspaceActions(deps);

    await actions.createInvoice({
      number: "F001-2",
      clientId: client.id,
      dueAt: "2026-08-31",
      amount: 250,
      currency: "PEN",
    });
    await actions.registerPayment(
      invoice.id,
      100,
      "transfer",
      "BCP-001",
    );
    await actions.registerBulkPayments([invoice.id], "transfer", "LOTE-1");
    await actions.registerPromise(invoice.id, "2026-08-05", 300, "Confirmada");

    expect(deps.commandGateway.createInvoice).toHaveBeenCalledWith({
      commandId: "command-1",
      number: "F001-2",
      clientId: client.id,
      issuedAt: "2026-07-27",
      dueAt: "2026-08-31",
      amount: 250,
      currency: "PEN",
    });
    expect(deps.commandGateway.registerPayment).toHaveBeenCalledWith({
      commandId: "command-2",
      invoiceId: invoice.id,
      amount: 100,
      currency: "PEN",
      method: "transfer",
      reference: "BCP-001",
    });
    expect(deps.commandGateway.registerBulkPayment).toHaveBeenCalledWith({
      commandId: "command-3",
      payments: [{
        invoiceId: invoice.id,
        amount: 1000,
        currency: "PEN",
      }],
      method: "transfer",
      reference: "LOTE-1",
    });
    expect(deps.commandGateway.registerPromise).toHaveBeenCalledWith({
      commandId: "command-4",
      invoiceId: invoice.id,
      promisedFor: "2026-08-05",
      promisedAmount: 300,
      currency: "PEN",
      note: "Confirmada",
    });
  });

  it("coordina tareas, disputas y estrategias con claves nuevas", async () => {
    const deps = dependencies();
    const actions = createSupabaseWorkspaceActions(deps);

    await actions.completeCollectionTask("task-1", "Contactado");
    await actions.createInvoiceDispute(invoice.id, "Importe incorrecto");
    await actions.updateInvoiceDispute("dispute-1", "resolving");
    await actions.saveCollectionRule({
      name: "Aviso preventivo",
      offsetDays: -3,
      channel: "whatsapp",
      active: true,
      requireHumanApproval: true,
    });

    expect(deps.commandGateway.completeCollectionTask).toHaveBeenCalledWith({
      commandId: "command-1",
      taskId: "task-1",
      outcome: "Contactado",
    });
    expect(deps.commandGateway.createInvoiceDispute).toHaveBeenCalledWith({
      commandId: "command-2",
      invoiceId: invoice.id,
      reason: "Importe incorrecto",
    });
    expect(deps.commandGateway.updateInvoiceDispute).toHaveBeenCalledWith({
      commandId: "command-3",
      disputeId: "dispute-1",
      status: "resolving",
    });
    expect(deps.commandGateway.saveCollectionRule).toHaveBeenCalledWith({
      commandId: "command-4",
      ruleId: undefined,
      name: "Aviso preventivo",
      offsetDays: -3,
      channel: "whatsapp",
      active: true,
      requireHumanApproval: true,
    });
  });

  it("rechaza permisos y estado incompleto antes de tocar adaptadores", async () => {
    const noPermission = dependencies({
      user: { ...owner, role: "sales" },
    });
    await expect(
      createSupabaseWorkspaceActions(noPermission).createInvoice({
        number: "F001-2",
        clientId: client.id,
        dueAt: "2026-08-31",
        amount: 250,
        currency: "PEN",
      }),
    ).rejects.toThrow("permiso");
    expect(noPermission.commandGateway.createInvoice).not.toHaveBeenCalled();

    const noWorkspace = dependencies({ workspace: null });
    await expect(
      createSupabaseWorkspaceActions(noWorkspace).registerPayment(
        invoice.id,
        100,
        "cash",
      ),
    ).rejects.toThrow("no está cargado");
    expect(noWorkspace.commandGateway.registerPayment).not.toHaveBeenCalled();

    const noOrganization = dependencies({ organization: null });
    await expect(
      createSupabaseWorkspaceActions(noOrganization).createInvoice({
        number: "F001-2",
        clientId: client.id,
        dueAt: "2026-08-31",
        amount: 250,
        currency: "PEN",
      }),
    ).rejects.toThrow("organizacional");
    expect(noOrganization.commandGateway.createInvoice).not.toHaveBeenCalled();
  });

  it("inyecta el reloj al administrar integraciones", async () => {
    const deps = dependencies();
    const actions = createSupabaseWorkspaceActions(deps);
    await actions.createApiClient({
      name: "ERP",
      environment: "production",
      contactName: "API Owner",
      contactEmail: "owner@example.test",
      scopes: ["invoices:read"],
      requestsPerMinute: 120,
      validityDays: 30,
    });

    expect(deps.apiClientGateway.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "ERP",
        expiresAt: "2026-08-26T12:00:00.000Z",
      }),
    );
  });
});
