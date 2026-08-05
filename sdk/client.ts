export type CurrencyCode = "PEN" | "COP" | "USD" | "CLP" | "MXN";
export type PaymentMethod = "transfer" | "yape" | "plin" | "cash" | "check";
export type InvoiceStatus =
  | "all"
  | "pending"
  | "promised"
  | "paid"
  | "overdue";

export type AccessTokenProvider = () =>
  | string
  | null
  | Promise<string | null>;
export type FetchTransport = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface CobraClaroClientOptions {
  functionsBaseUrl: string;
  getAccessToken?: AccessTokenProvider;
  apiKey?: string;
  fetch?: FetchTransport;
}

export interface CommandOptions {
  idempotencyKey: string;
  signal?: AbortSignal;
}

export interface ReadOptions {
  signal?: AbortSignal;
}

export interface CreateInvoiceInput {
  clientId: string;
  number: string;
  issuedAt: string;
  dueAt: string;
  currency: CurrencyCode;
  amount: number;
}

export interface RegisterPaymentInput {
  invoiceId: string;
  amount: number;
  currency: CurrencyCode;
  method: PaymentMethod;
  reference?: string;
}

export interface RegisterBulkPaymentInput {
  payments: Array<Pick<RegisterPaymentInput, "invoiceId" | "amount" | "currency">>;
  method: PaymentMethod;
  reference?: string;
}

export interface RegisterPromiseInput {
  invoiceId: string;
  promisedFor: string;
  promisedAmount: number;
  currency: CurrencyCode;
  note?: string;
}

export interface CreditEvaluationInput {
  clientId: string;
  requestedAmount: number;
  currency: CurrencyCode;
}

export interface CreateInvoiceResult {
  invoiceId: string;
  eventId: string;
}

export interface RegisterPaymentResult {
  paymentId: string;
  invoiceId: string;
  remainingBalance: number;
  eventId: string;
}

export interface RegisterBulkPaymentResult {
  count: number;
  payments: RegisterPaymentResult[];
}

export interface RegisterPromiseResult {
  promiseId: string;
  eventId: string;
}

export interface CreditEvaluationResult {
  evaluationId: string;
  clientId: string;
  requestedAmount: number;
  availableCredit: number;
  currency: CurrencyCode;
  risk: "healthy" | "watch" | "critical";
  decision: "approved" | "review" | "rejected";
  rationale: string;
  eventId: string;
}

export interface PortfolioSummary {
  currency: CurrencyCode;
  openInvoiceCount: number;
  portfolio: number;
  overdueInvoiceCount: number;
  overdueAmount: number;
  recovered?: number;
  activePromiseCount?: number;
  activePromiseAmount?: number;
  averageCollectionDays?: number;
  computedAt?: string;
}

export interface ClientRiskSummary {
  totalClients: number;
  healthyClients: number;
  watchClients: number;
  criticalClients: number;
  computedAt?: string;
}

export interface SearchPage {
  items: Array<Record<string, unknown>>;
  hasMore: boolean;
  nextCursor?: string | null;
}

export interface InvoiceSearch {
  search?: string;
  status?: InvoiceStatus;
  pageSize?: number;
  cursor?: string;
}

export interface ClientSearch {
  search?: string;
  pageSize?: number;
  cursor?: string;
}

type ApiEnvelope<T> = {
  apiVersion: string;
  requestId: string;
  data: T;
};

export class CobraClaroApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId: string | null,
    public readonly retriable: boolean,
  ) {
    super(message);
    this.name = "CobraClaroApiError";
  }
}

export class CobraClaroNetworkError extends Error {
  readonly retriable: boolean;

  constructor(message: string, retriable = true) {
    super(message);
    this.name = "CobraClaroNetworkError";
    this.retriable = retriable;
  }
}

export class CobraClaroProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CobraClaroProtocolError";
  }
}

function normalizedBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError("functionsBaseUrl no es una URL válida.");
  }
  const local =
    url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (
    (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new TypeError(
      "functionsBaseUrl debe usar HTTPS y no contener credenciales.",
    );
  }
  return url.toString().replace(/\/+$/u, "");
}

export function assertIdempotencyKey(value: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/u.test(value)) {
    throw new TypeError("idempotencyKey no es válida.");
  }
  return value;
}

export function assertApiKey(value: string): string {
  if (!/^cc_live_[0-9a-f]{12}_[0-9a-f]{64}$/u.test(value)) {
    throw new TypeError("apiKey debe tener el formato cc_live_<prefix>_<secret>.");
  }
  return value;
}

function queryString(
  values: Record<string, string | number | undefined>,
): string {
  const parameters = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") {
      parameters.set(key, String(value));
    }
  }
  const serialized = parameters.toString();
  return serialized ? `?${serialized}` : "";
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export class CobraClaroClient {
  private readonly baseUrl: string;
  private readonly tokenProvider?: AccessTokenProvider;
  private readonly apiKey?: string;
  private readonly transport: FetchTransport;

  constructor(options: CobraClaroClientOptions) {
    this.baseUrl = normalizedBaseUrl(options.functionsBaseUrl);
    this.tokenProvider = options.getAccessToken;
    this.apiKey = options.apiKey === undefined
      ? undefined
      : assertApiKey(options.apiKey);
    if (!this.tokenProvider && !this.apiKey) {
      throw new TypeError("Se requiere getAccessToken o una apiKey.");
    }
    this.transport = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  private async request<T>(
    path: string,
    init: RequestInit,
    credentialKind: "session" | "session-or-api-key",
  ): Promise<ApiEnvelope<T>> {
    const token = (await this.tokenProvider?.())?.trim();
    const credential = token ||
      (credentialKind === "session-or-api-key" ? this.apiKey : undefined);
    if (!credential) {
      throw new CobraClaroApiError(
        401,
        "session_required",
        "Se requiere una sesión de usuario.",
        null,
        false,
      );
    }
    let response: Response;
    try {
      response = await this.transport(`${this.baseUrl}/${path}`, {
        ...init,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${credential}`,
          ...init.headers,
        },
      });
    } catch {
      const aborted = init.signal?.aborted === true;
      throw new CobraClaroNetworkError(
        aborted ? "La solicitud fue cancelada." : "No se pudo contactar la API.",
        !aborted,
      );
    }
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new CobraClaroProtocolError("La API no devolvió JSON válido.");
    }
    const envelope = record(payload);
    const requestId =
      typeof envelope?.requestId === "string" ? envelope.requestId : null;
    if (!response.ok) {
      const detail = record(envelope?.error);
      const code =
        typeof detail?.code === "string" ? detail.code : "unexpected_response";
      const message =
        typeof detail?.message === "string"
          ? detail.message
          : "La API rechazó la solicitud.";
      throw new CobraClaroApiError(
        response.status,
        code,
        message,
        requestId,
        response.status === 429 || response.status >= 500,
      );
    }
    if (
      !envelope ||
      typeof envelope.apiVersion !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/u.test(envelope.apiVersion) ||
      requestId === null ||
      !("data" in envelope)
    ) {
      throw new CobraClaroProtocolError("El sobre de API no es válido.");
    }
    return envelope as unknown as ApiEnvelope<T>;
  }

  private command<T>(
    resource: string,
    body: Record<string, unknown>,
    options: CommandOptions,
  ): Promise<ApiEnvelope<T>> {
    return this.request<T>(
      `command-api-v1/${resource}`,
      {
        method: "POST",
        body: JSON.stringify(body),
        signal: options.signal,
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": assertIdempotencyKey(options.idempotencyKey),
        },
      },
      "session",
    );
  }

  createInvoice(input: CreateInvoiceInput, options: CommandOptions) {
    return this.command<CreateInvoiceResult>("invoices", {
      clientId: input.clientId,
      number: input.number,
      issuedAt: input.issuedAt,
      dueAt: input.dueAt,
      currency: input.currency,
      amount: input.amount,
    }, options);
  }

  registerPayment(input: RegisterPaymentInput, options: CommandOptions) {
    return this.command<RegisterPaymentResult>("payments", {
      invoiceId: input.invoiceId,
      amount: input.amount,
      currency: input.currency,
      method: input.method,
      ...(input.reference === undefined ? {} : { reference: input.reference }),
    }, options);
  }

  registerBulkPayment(input: RegisterBulkPaymentInput, options: CommandOptions) {
    return this.command<RegisterBulkPaymentResult>("bulk-payments", {
      payments: input.payments,
      method: input.method,
      ...(input.reference === undefined ? {} : { reference: input.reference }),
    }, options);
  }

  registerPromise(input: RegisterPromiseInput, options: CommandOptions) {
    return this.command<RegisterPromiseResult>("payment-promises", {
      invoiceId: input.invoiceId,
      promisedFor: input.promisedFor,
      promisedAmount: input.promisedAmount,
      currency: input.currency,
      ...(input.note === undefined ? {} : { note: input.note }),
    }, options);
  }

  evaluateCredit(input: CreditEvaluationInput, options: CommandOptions) {
    return this.command<CreditEvaluationResult>("credit-evaluations", {
      clientId: input.clientId,
      requestedAmount: input.requestedAmount,
      currency: input.currency,
    }, options);
  }

  portfolio(options: ReadOptions = {}) {
    return this.request<PortfolioSummary>(
      "read-api-v1/portfolio",
      {
        method: "GET",
        signal: options.signal,
      },
      "session-or-api-key",
    );
  }

  clientRisks(options: ReadOptions = {}) {
    return this.request<ClientRiskSummary>(
      "read-api-v1/client-risks",
      {
        method: "GET",
        signal: options.signal,
      },
      "session-or-api-key",
    );
  }

  invoices(query: InvoiceSearch = {}, options: ReadOptions = {}) {
    return this.request<SearchPage>(
      `read-api-v1/invoices${queryString({
        search: query.search,
        status: query.status,
        pageSize: query.pageSize,
        cursor: query.cursor,
      })}`,
      { method: "GET", signal: options.signal },
      "session-or-api-key",
    );
  }

  clients(query: ClientSearch = {}, options: ReadOptions = {}) {
    return this.request<SearchPage>(
      `read-api-v1/clients${queryString({
        search: query.search,
        pageSize: query.pageSize,
        cursor: query.cursor,
      })}`,
      { method: "GET", signal: options.signal },
      "session-or-api-key",
    );
  }
}
