import { describe, expect, it } from "vitest";
import {
  parseReadApiRequest,
  ReadApiInputError,
  READ_API_LIFECYCLE,
  encodeReadApiCursor,
  readApiLifecycleHeaders,
  toPublicReadApiData,
} from "./read-api-contract";

describe("read API v1 contract", () => {
  it("publica una política activa sin fingir deprecación", () => {
    expect(readApiLifecycleHeaders()).toEqual({
      "X-API-Version": READ_API_LIFECYCLE.contractRevision,
      "X-API-Major-Version": "1",
      "X-API-Lifecycle": "active",
    });
  });

  it("forma Deprecation y Sunset con doce meses de aviso", () => {
    const headers = readApiLifecycleHeaders({
      ...READ_API_LIFECYCLE,
      status: "deprecated",
      deprecationAt: "2027-01-01T00:00:00Z",
      sunsetAt: "2028-01-01T00:00:00Z",
      deprecationDocumentationUrl:
        "https://developers.cobraclaro.example/api/v1/deprecation",
    });

    expect(headers).toMatchObject({
      Deprecation: `@${Date.parse("2027-01-01T00:00:00Z") / 1000}`,
      Sunset: "Sat, 01 Jan 2028 00:00:00 GMT",
      Link:
        "<https://developers.cobraclaro.example/api/v1/deprecation>; " +
        'rel="deprecation"; type="text/html"',
      "X-API-Lifecycle": "deprecated",
    });
  });

  it.each([
    {
      ...READ_API_LIFECYCLE,
      status: "deprecated" as const,
      deprecationAt: "2027-01-01T00:00:00Z",
      sunsetAt: "2027-12-31T00:00:00Z",
      deprecationDocumentationUrl:
        "https://developers.cobraclaro.example/api/v1/deprecation",
    },
    {
      ...READ_API_LIFECYCLE,
      status: "deprecated" as const,
      deprecationAt: null,
      sunsetAt: null,
      deprecationDocumentationUrl: null,
    },
    {
      ...READ_API_LIFECYCLE,
      status: "deprecated" as const,
      deprecationAt: "2027-01-01T00:00:00Z",
      sunsetAt: "2028-01-01T00:00:00Z",
      deprecationDocumentationUrl:
        "http://developers.cobraclaro.example/api/v1/deprecation",
    },
  ])("rechaza una transición de ciclo de vida insegura: %#", (lifecycle) => {
    expect(() => readApiLifecycleHeaders(lifecycle)).toThrow(TypeError);
  });

  it("mapea recursos agregados a RPCs estables", () => {
    expect(
      parseReadApiRequest(new URL("https://api.test/read-api-v1/portfolio")),
    ).toEqual({ resource: "portfolio", rpc: "portfolio_summary" });
    expect(
      parseReadApiRequest(new URL("https://api.test/v1/client-risks")),
    ).toEqual({ resource: "client-risks", rpc: "client_risk_summary" });
  });

  it("normaliza la página de facturas", () => {
    expect(
      parseReadApiRequest(
        new URL(
          "https://api.test/v1/invoices?search=acme&status=overdue&pageSize=25",
        ),
      ),
    ).toEqual({
      resource: "invoices",
      rpc: "search_invoice_page",
      args: {
        search_text: "acme",
        status_filter: "overdue",
        cursor_due_at: null,
        cursor_id: null,
        page_size: 25,
      },
    });
  });

  it("conserva el cursor completo de clientes", () => {
    const cursor = encodeReadApiCursor({
      kind: "client",
      nameKey: "álvarez",
      id: "id-1",
    });
    expect(
      parseReadApiRequest(
        new URL(
          `https://api.test/v1/clients?cursor=${cursor}`,
        ),
      ).args,
    ).toMatchObject({
      cursor_name_key: "álvarez",
      cursor_id: "id-1",
      page_size: 24,
    });
  });

  it("publica un token opaco en vez de columnas internas", () => {
    const data = toPublicReadApiData("invoices", {
      items: [],
      hasMore: true,
      nextCursor: { dueAt: "2026-08-01", id: "invoice-1" },
    }) as Record<string, unknown>;
    expect(typeof data.nextCursor).toBe("string");
    expect(String(data.nextCursor)).not.toContain("dueAt");
    expect(
      parseReadApiRequest(
        new URL(`https://api.test/v1/invoices?cursor=${data.nextCursor}`),
      ).args,
    ).toMatchObject({
      cursor_due_at: "2026-08-01",
      cursor_id: "invoice-1",
    });
  });

  it.each([
    "https://api.test/v1/invoices?pageSize=101",
    "https://api.test/v1/invoices?status=unknown",
    "https://api.test/v1/clients?cursor=not-valid-json",
    "https://api.test/v1/invoices?organizationId=org-2",
    "https://api.test/v1/unknown",
  ])("rechaza parámetros fuera del contrato: %s", (url) => {
    expect(() => parseReadApiRequest(new URL(url))).toThrow(ReadApiInputError);
  });
});
