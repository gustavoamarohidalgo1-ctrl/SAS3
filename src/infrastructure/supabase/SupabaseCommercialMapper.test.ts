import { describe, expect, it } from "vitest";
import { mapCommercialWorkspace } from "./SupabaseCommercialMapper";

describe("mapCommercialWorkspace", () => {
  it("normaliza toda la lectura comercial", () => {
    const mapped = mapCommercialWorkspace({
      orders: [{
        id: "order-1", clientId: "client-1", salespersonId: null,
        number: "PED-1", amount: 10.129, currency: "PEN",
        status: "fulfilled", rationale: "Facturado correctamente.",
        reviewedBy: "admin-1", reviewedAt: "2026-07-29T10:00:00Z",
        invoiceId: "invoice-1", createdAt: "2026-07-29T09:00:00Z",
      }],
      notifications: [{
        id: "invoice:1", kind: "invoice", severity: "warning",
        title: "Factura vencida", detail: "Cliente",
        entityId: "invoice-1", readAt: "2026-07-29T10:00:00Z",
        createdAt: "2026-07-01",
      }],
      documents: [{
        id: "doc-1", clientId: "client-1", invoiceId: null,
        kind: "statement", fileName: "estado.pdf", status: "ready",
        checksumSha256: "a".repeat(64),
        expiresAt: "2026-08-05T00:00:00Z",
        createdAt: "2026-07-29T10:00:00Z",
      }],
      audit: [{
        id: "audit-1", actorName: "Admin", entityType: "sales_order",
        entityId: "order-1", action: "fulfill",
        createdAt: "2026-07-29T10:00:00Z",
      }],
      importJobs: [{
        id: "job-1", fileName: "cartera.csv", status: "completed",
        totalRows: 250, processedRows: 250, importedRows: 240,
        skippedRows: 8, failedRows: 2, createdAt: "2026-07-29T10:00:00Z",
      }],
      templateDrafts: [{
        id: "template-1", name: "recordatorio", language: "es_PE",
        category: "UTILITY", body: "Hola {{cliente}}",
        variables: ["cliente"], status: "processing_provider",
        updatedAt: "2026-07-29T10:00:00Z",
      }],
    });
    expect(mapped.salesOrders[0]).toMatchObject({
      amount: 10.13, invoiceId: "invoice-1",
    });
    expect(mapped.secureDocuments[0].checksumSha256).toHaveLength(64);
    expect(mapped.importJobs[0].skippedRows).toBe(8);
    expect(mapped.messageTemplateDrafts[0].status)
      .toBe("processing_provider");
  });

  it("rechaza sobres y listas mal formados", () => {
    const minimal = mapCommercialWorkspace({
      orders: [{
        id: "order-2", clientId: "client-1", number: "PED-2",
        amount: 1, currency: "PEN", status: "pending_approval",
        createdAt: "2026-07-29",
      }],
      notifications: [{
        id: "system:1", kind: "system", severity: "info",
        title: "Sistema", detail: "Operativo", createdAt: "2026-07-29",
      }],
      documents: [{
        id: "doc-2", clientId: "client-1", kind: "statement",
        fileName: "statement.pdf", status: "pending",
        createdAt: "2026-07-29",
      }],
      audit: [],
      importJobs: [{
        id: "job-2", fileName: "file.csv", status: "queued",
        totalRows: 250, processedRows: 0, importedRows: 0,
        failedRows: 0, createdAt: "2026-07-29",
      }],
      templateDrafts: [],
    });
    expect(minimal.salesOrders[0].salespersonId).toBeUndefined();
    expect(minimal.notifications[0].readAt).toBeUndefined();
    expect(minimal.secureDocuments[0].checksumSha256).toBeUndefined();
    expect(minimal.importJobs[0].skippedRows).toBe(0);
    expect(() => mapCommercialWorkspace(null)).toThrow("formato válido");
    expect(() => mapCommercialWorkspace({
      orders: null, notifications: [], documents: [], audit: [],
      importJobs: [], templateDrafts: [],
    })).toThrow("formato válido");
  });
});
