import { describe, expect, it, vi } from "vitest";
import {
  COMMAND_API_LIFECYCLE,
  COMMAND_API_VERSION,
  parseCommandApiRequest,
} from "../shared/command-api-contract";
import {
  encodeReadApiCursor,
  parseReadApiRequest,
  READ_API_LIFECYCLE,
  READ_API_VERSION,
} from "../shared/read-api-contract";
import {
  assertIdempotencyKey,
  CobraClaroClient,
  type FetchTransport,
} from "./index";

// Este archivo fija la paridad entre los literales duplicados en el SDK
// (monedas, métodos de pago, regex de Idempotency-Key, rutas, apiVersion) y
// los contratos compartidos que ejecutan las edge functions. Debe fallar si
// alguien edita un lado sin actualizar el otro.

const baseUrl = "https://project.supabase.co/functions/v1";
const uuid = (suffix: string) =>
  `00000000-0000-4000-8000-0000000000${suffix}`;

const commandUrl = (resource: string) =>
  new URL(`${baseUrl}/command-api-v1/${resource}`);
const readUrl = (resource: string, query = "") =>
  new URL(`${baseUrl}/read-api-v1/${resource}${query}`);

function acceptsCommand(
  resource: string,
  key: string,
  body: Record<string, unknown>,
): boolean {
  try {
    parseCommandApiRequest(commandUrl(resource), key, body);
    return true;
  } catch {
    return false;
  }
}

function acceptsRead(resource: string, query = ""): boolean {
  try {
    parseReadApiRequest(readUrl(resource, query));
    return true;
  } catch {
    return false;
  }
}

async function capture(
  run: (sdk: CobraClaroClient) => Promise<unknown>,
): Promise<{ url: URL; init: RequestInit }> {
  const fetch = vi.fn<FetchTransport>().mockResolvedValue(
    new Response(
      JSON.stringify({
        apiVersion: "2026-07-27",
        requestId: "request-1",
        data: null,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
  const sdk = new CobraClaroClient({
    functionsBaseUrl: baseUrl,
    getAccessToken: () => "jwt-secret",
    fetch,
  });
  await run(sdk);
  const call = fetch.mock.calls[0];
  if (!call) throw new Error("El SDK no emitió la solicitud esperada.");
  return {
    url: new URL(String(call[0])),
    init: call[1] ?? {},
  };
}

function idempotencyHeader(init: RequestInit): string {
  const headers = init.headers as Record<string, string>;
  const key = headers["Idempotency-Key"];
  if (!key) throw new Error("El comando salió sin Idempotency-Key.");
  return key;
}

describe("paridad SDK ↔ contratos compartidos", () => {
  it("comparte revisión de contrato y versión mayor en ambas APIs", () => {
    expect(READ_API_VERSION).toBe(COMMAND_API_VERSION);
    // El SDK solo acepta sobres cuya apiVersion cumple este formato.
    expect(READ_API_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    expect(READ_API_LIFECYCLE.majorVersion).toBe(1);
    expect(COMMAND_API_LIFECYCLE.majorVersion).toBe(1);
    expect(READ_API_LIFECYCLE.contractRevision).toBe(READ_API_VERSION);
    expect(COMMAND_API_LIFECYCLE.contractRevision).toBe(COMMAND_API_VERSION);
  });

  it("enruta comandos del SDK a los recursos y RPC del contrato", async () => {
    const cases = [
      {
        run: (sdk: CobraClaroClient) =>
          sdk.createInvoice({
            clientId: uuid("01"),
            number: "F-001",
            issuedAt: "2026-07-01",
            dueAt: "2026-08-01",
            currency: "PEN",
            amount: 100,
          }, { idempotencyKey: "parity-command-001" }),
        resource: "invoices",
        rpc: "create_invoice",
        args: {
          client_id: uuid("01"),
          number: "F-001",
          issued_at: "2026-07-01",
          due_at: "2026-08-01",
          currency: "PEN",
          amount: 100,
          idempotency_key: "parity-command-001",
        },
      },
      {
        run: (sdk: CobraClaroClient) =>
          sdk.registerBulkPayment({
            payments: [{ invoiceId: uuid("03"), amount: 55, currency: "PEN" }],
            method: "cash",
            reference: "LOTE-1",
          }, { idempotencyKey: "parity-command-bulk-003" }),
        resource: "bulk-payments",
        rpc: "register_bulk_payment",
        args: {
          payment_items: [{ invoiceId: uuid("03"), amount: 55, currency: "PEN" }],
          method: "cash",
          reference: "LOTE-1",
          idempotency_key: "parity-command-bulk-003",
        },
      },
      {
        run: (sdk: CobraClaroClient) =>
          sdk.registerPayment({
            invoiceId: uuid("02"),
            amount: 40,
            currency: "COP",
            method: "transfer",
            reference: "REF-1",
          }, { idempotencyKey: "parity-command-002" }),
        resource: "payments",
        rpc: "register_payment",
        args: {
          invoice_id: uuid("02"),
          amount: 40,
          currency: "COP",
          method: "transfer",
          reference: "REF-1",
          idempotency_key: "parity-command-002",
        },
      },
      {
        run: (sdk: CobraClaroClient) =>
          sdk.registerPromise({
            invoiceId: uuid("03"),
            promisedFor: "2026-08-15",
            promisedAmount: 55,
            currency: "USD",
          }, { idempotencyKey: "parity-command-003" }),
        resource: "payment-promises",
        rpc: "register_payment_promise",
        args: {
          invoice_id: uuid("03"),
          promised_for: "2026-08-15",
          promised_amount: 55,
          currency: "USD",
          note: null,
          idempotency_key: "parity-command-003",
        },
      },
      {
        run: (sdk: CobraClaroClient) =>
          sdk.evaluateCredit({
            clientId: uuid("04"),
            requestedAmount: 900,
            currency: "CLP",
          }, { idempotencyKey: "parity-command-004" }),
        resource: "credit-evaluations",
        rpc: "record_credit_evaluation",
        args: {
          client_id: uuid("04"),
          requested_amount: 900,
          currency: "CLP",
          idempotency_key: "parity-command-004",
        },
      },
    ] as const;

    for (const entry of cases) {
      const { url, init } = await capture(entry.run);
      expect(url.pathname).toContain(
        `command-api-v${COMMAND_API_LIFECYCLE.majorVersion}/${entry.resource}`,
      );
      const call = parseCommandApiRequest(
        url,
        idempotencyHeader(init),
        JSON.parse(String(init.body)),
      );
      expect(call.resource).toBe(entry.resource);
      expect(call.rpc).toBe(entry.rpc);
      expect(call.args).toEqual(entry.args);
    }
  });

  it("enruta lecturas del SDK a los recursos y RPC del contrato", async () => {
    const portfolio = await capture((sdk) => sdk.portfolio());
    expect(parseReadApiRequest(portfolio.url)).toEqual({
      resource: "portfolio",
      rpc: "portfolio_summary",
    });

    const risks = await capture((sdk) => sdk.clientRisks());
    expect(parseReadApiRequest(risks.url)).toEqual({
      resource: "client-risks",
      rpc: "client_risk_summary",
    });
    expect(risks.url.pathname).toContain(
      `read-api-v${READ_API_LIFECYCLE.majorVersion}/`,
    );
  });

  it("emite filtros y cursores de facturas que el contrato acepta", async () => {
    const cursor = encodeReadApiCursor({
      kind: "invoice",
      dueAt: "2026-08-01",
      id: uuid("09"),
    });
    const { url } = await capture((sdk) =>
      sdk.invoices({
        search: "acme",
        status: "overdue",
        pageSize: 25,
        cursor,
      })
    );
    expect(parseReadApiRequest(url)).toEqual({
      resource: "invoices",
      rpc: "search_invoice_page",
      args: {
        search_text: "acme",
        status_filter: "overdue",
        cursor_due_at: "2026-08-01",
        cursor_id: uuid("09"),
        page_size: 25,
      },
    });
  });

  it("emite filtros y cursores de clientes que el contrato acepta", async () => {
    const cursor = encodeReadApiCursor({
      kind: "client",
      nameKey: "acme",
      id: uuid("10"),
    });
    const { url } = await capture((sdk) =>
      sdk.clients({ search: "acme", pageSize: 12, cursor })
    );
    expect(parseReadApiRequest(url)).toEqual({
      resource: "clients",
      rpc: "search_client_page",
      args: {
        search_text: "acme",
        cursor_name_key: "acme",
        cursor_id: uuid("10"),
        page_size: 12,
      },
    });
  });

  it("comparte exactamente el mismo conjunto de monedas", () => {
    const body = {
      clientId: uuid("01"),
      number: "F-001",
      issuedAt: "2026-07-01",
      dueAt: "2026-08-01",
      amount: 1,
    };
    // Conjunto declarado por el tipo CurrencyCode del SDK.
    for (const currency of ["PEN", "COP", "USD", "CLP", "MXN"]) {
      expect(
        acceptsCommand("invoices", "parity-key-001", { ...body, currency }),
      ).toBe(true);
    }
    for (const currency of ["EUR", "GBP", "ARS", "pen", ""]) {
      expect(
        acceptsCommand("invoices", "parity-key-001", { ...body, currency }),
      ).toBe(false);
    }
  });

  it("comparte exactamente el mismo conjunto de métodos de pago", () => {
    const body = {
      invoiceId: uuid("02"),
      amount: 1,
      currency: "PEN",
    };
    // Conjunto declarado por el tipo PaymentMethod del SDK.
    for (const method of ["transfer", "yape", "plin", "cash", "check"]) {
      expect(
        acceptsCommand("payments", "parity-key-002", { ...body, method }),
      ).toBe(true);
    }
    for (const method of ["card", "crypto", "TRANSFER", ""]) {
      expect(
        acceptsCommand("payments", "parity-key-002", { ...body, method }),
      ).toBe(false);
    }
  });

  it("aplica la misma regla de Idempotency-Key en ambos lados", () => {
    const body = {
      clientId: uuid("04"),
      requestedAmount: 1,
      currency: "PEN",
    };
    const cases: Array<[string, boolean]> = [
      ["1234567", false],
      ["12345678", true],
      ["a".repeat(128), true],
      ["a".repeat(129), false],
      ["-abcdefg", false],
      [".abcdefg", false],
      ["key con espacio", false],
      ["key_ok:1.2-3", true],
    ];
    for (const [value, expected] of cases) {
      let sdkAccepts = true;
      try {
        assertIdempotencyKey(value);
      } catch {
        sdkAccepts = false;
      }
      expect(sdkAccepts).toBe(expected);
      expect(acceptsCommand("credit-evaluations", value, body)).toBe(expected);
    }
  });

  it("comparte los estados de factura del filtro de lectura", () => {
    // Conjunto declarado por el tipo InvoiceStatus del SDK.
    for (const status of ["all", "pending", "promised", "paid", "overdue"]) {
      expect(acceptsRead("invoices", `?status=${status}`)).toBe(true);
    }
    for (const status of ["cancelled", "draft", "ALL", ""]) {
      expect(acceptsRead("invoices", `?status=${status}`)).toBe(false);
    }
  });

  it("fija los límites de paginación y búsqueda del contrato", () => {
    expect(acceptsRead("invoices", "?pageSize=1")).toBe(true);
    expect(acceptsRead("invoices", "?pageSize=100")).toBe(true);
    expect(acceptsRead("invoices", "?pageSize=0")).toBe(false);
    expect(acceptsRead("invoices", "?pageSize=101")).toBe(false);
    expect(acceptsRead("clients", "?pageSize=-1")).toBe(false);
    expect(acceptsRead("clients", "?pageSize=abc")).toBe(false);
    // Tamaños por omisión que el SDK asume al no enviar pageSize.
    expect(parseReadApiRequest(readUrl("invoices")).args).toMatchObject({
      page_size: 50,
    });
    expect(parseReadApiRequest(readUrl("clients")).args).toMatchObject({
      page_size: 24,
    });
    // Búsqueda acotada a 200 caracteres.
    expect(acceptsRead("clients", `?search=${"a".repeat(200)}`)).toBe(true);
    expect(acceptsRead("clients", `?search=${"a".repeat(201)}`)).toBe(false);
    // Los parámetros desconocidos se rechazan en todas las lecturas.
    expect(acceptsRead("portfolio", "?foo=1")).toBe(false);
    expect(acceptsRead("invoices", "?foo=1")).toBe(false);
  });

  it("mantiene los cursores opacos y ligados a su recurso", () => {
    expect(acceptsRead("invoices", "?cursor=!!!")).toBe(false);
    const clientCursor = encodeReadApiCursor({
      kind: "client",
      nameKey: "acme",
      id: uuid("10"),
    });
    // Un cursor de clientes no es válido para facturas.
    expect(acceptsRead("invoices", `?cursor=${clientCursor}`)).toBe(false);
  });
});
