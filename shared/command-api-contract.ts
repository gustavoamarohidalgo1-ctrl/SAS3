import {
  apiLifecycleHeaders,
  type ApiLifecycle,
} from "./api-lifecycle";

export const COMMAND_API_VERSION = "2026-07-27";
export const COMMAND_API_LIFECYCLE = {
  majorVersion: 1,
  contractRevision: COMMAND_API_VERSION,
  status: "active",
  introducedAt: "2026-07-27T00:00:00Z",
  deprecationAt: null,
  sunsetAt: null,
  deprecationDocumentationUrl: null,
  minimumNoticeDays: 365,
} as const satisfies ApiLifecycle;

export function commandApiLifecycleHeaders() {
  return apiLifecycleHeaders(COMMAND_API_LIFECYCLE);
}

export type CommandApiResource =
  | "invoices"
  | "payments"
  | "bulk-payments"
  | "payment-promises"
  | "credit-evaluations";

export type CommandApiCall = {
  resource: CommandApiResource;
  rpc:
    | "create_invoice"
    | "register_payment"
    | "register_bulk_payment"
    | "register_payment_promise"
    | "record_credit_evaluation";
  args: Record<string, unknown>;
};

export class CommandApiInputError extends Error {}

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const currencies = ["PEN", "COP", "USD", "CLP", "MXN"] as const;
const paymentMethods = ["transfer", "yape", "plin", "cash", "check"] as const;

function bodyRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new CommandApiInputError("El cuerpo debe ser un objeto JSON.");
  }
  return value as Record<string, unknown>;
}

function exactKeys(
  body: Record<string, unknown>,
  required: string[],
  optional: string[] = [],
) {
  const allowed = new Set([...required, ...optional]);
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) {
      throw new CommandApiInputError(`El campo ${key} no está permitido.`);
    }
  }
  for (const key of required) {
    if (!(key in body)) {
      throw new CommandApiInputError(`El campo ${key} es obligatorio.`);
    }
  }
}

function text(
  body: Record<string, unknown>,
  key: string,
  maximum: number,
): string {
  const value = body[key];
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.length > maximum
  ) {
    throw new CommandApiInputError(`El campo ${key} no es válido.`);
  }
  return value.trim();
}

function optionalText(
  body: Record<string, unknown>,
  key: string,
  maximum: number,
): string | null {
  if (body[key] === undefined || body[key] === null) return null;
  return text(body, key, maximum);
}

function identifier(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== "string" || !uuid.test(value)) {
    throw new CommandApiInputError(`El campo ${key} debe ser UUID.`);
  }
  return value.toLowerCase();
}

function date(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) {
    throw new CommandApiInputError(`El campo ${key} debe ser una fecha.`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new CommandApiInputError(`El campo ${key} debe ser una fecha real.`);
  }
  return value;
}

function currency(body: Record<string, unknown>): string {
  const value = body.currency;
  if (typeof value !== "string" || !currencies.includes(
    value as (typeof currencies)[number],
  )) {
    throw new CommandApiInputError("La moneda no es válida.");
  }
  return value;
}

function amount(body: Record<string, unknown>, key: string): number {
  const value = body[key];
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value <= 0 ||
    value > 1_000_000_000_000
  ) {
    throw new CommandApiInputError(`El campo ${key} no es un monto válido.`);
  }
  return value;
}

function idempotencyKey(value: string | null): string {
  if (
    value === null ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/u.test(value)
  ) {
    throw new CommandApiInputError(
      "Idempotency-Key debe contener entre 8 y 128 caracteres seguros.",
    );
  }
  return value;
}

export function parseCommandApiRequest(
  url: URL,
  key: string | null,
  bodyValue: unknown,
): CommandApiCall {
  if ([...url.searchParams.keys()].length > 0) {
    throw new CommandApiInputError("Los comandos no aceptan query parameters.");
  }
  const body = bodyRecord(bodyValue);
  const commandKey = idempotencyKey(key);
  const resource = url.pathname.split("/").filter(Boolean).at(-1);
  if (resource === "invoices") {
    exactKeys(body, [
      "clientId", "number", "issuedAt", "dueAt", "currency", "amount",
    ]);
    const issuedAt = date(body, "issuedAt");
    const dueAt = date(body, "dueAt");
    if (dueAt < issuedAt) {
      throw new CommandApiInputError("dueAt no puede ser anterior a issuedAt.");
    }
    return {
      resource,
      rpc: "create_invoice",
      args: {
        client_id: identifier(body, "clientId"),
        number: text(body, "number", 100),
        issued_at: issuedAt,
        due_at: dueAt,
        currency: currency(body),
        amount: amount(body, "amount"),
        idempotency_key: commandKey,
      },
    };
  }
  if (resource === "payments") {
    exactKeys(
      body,
      ["invoiceId", "amount", "currency", "method"],
      ["reference"],
    );
    const method = body.method;
    if (
      typeof method !== "string" ||
      !paymentMethods.includes(method as (typeof paymentMethods)[number])
    ) {
      throw new CommandApiInputError("El método de pago no es válido.");
    }
    return {
      resource,
      rpc: "register_payment",
      args: {
        invoice_id: identifier(body, "invoiceId"),
        amount: amount(body, "amount"),
        currency: currency(body),
        method,
        reference: optionalText(body, "reference", 200),
        idempotency_key: commandKey,
      },
    };
  }
  if (resource === "bulk-payments") {
    exactKeys(body, ["payments", "method"], ["reference"]);
    const method = body.method;
    if (
      typeof method !== "string" ||
      !paymentMethods.includes(method as (typeof paymentMethods)[number])
    ) {
      throw new CommandApiInputError("El método de pago no es válido.");
    }
    if (!Array.isArray(body.payments) || body.payments.length < 1 ||
      body.payments.length > 100) {
      throw new CommandApiInputError("El lote debe contener entre 1 y 100 pagos.");
    }
    const seen = new Set<string>();
    const payments = body.payments.map((raw) => {
      const payment = bodyRecord(raw);
      exactKeys(payment, ["invoiceId", "amount", "currency"]);
      const invoiceId = identifier(payment, "invoiceId");
      if (seen.has(invoiceId)) {
        throw new CommandApiInputError("El lote contiene facturas duplicadas.");
      }
      seen.add(invoiceId);
      return {
        invoiceId,
        amount: amount(payment, "amount"),
        currency: currency(payment),
      };
    });
    return {
      resource,
      rpc: "register_bulk_payment",
      args: {
        payment_items: payments,
        method,
        reference: optionalText(body, "reference", 200),
        idempotency_key: commandKey,
      },
    };
  }
  if (resource === "payment-promises") {
    exactKeys(
      body,
      ["invoiceId", "promisedFor", "promisedAmount", "currency"],
      ["note"],
    );
    return {
      resource,
      rpc: "register_payment_promise",
      args: {
        invoice_id: identifier(body, "invoiceId"),
        promised_for: date(body, "promisedFor"),
        promised_amount: amount(body, "promisedAmount"),
        currency: currency(body),
        note: optionalText(body, "note", 500),
        idempotency_key: commandKey,
      },
    };
  }
  if (resource === "credit-evaluations") {
    exactKeys(body, ["clientId", "requestedAmount", "currency"]);
    return {
      resource,
      rpc: "record_credit_evaluation",
      args: {
        client_id: identifier(body, "clientId"),
        requested_amount: amount(body, "requestedAmount"),
        currency: currency(body),
        idempotency_key: commandKey,
      },
    };
  }
  throw new CommandApiInputError("El recurso de comandos no existe.");
}
