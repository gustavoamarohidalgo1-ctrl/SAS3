export type PaymentIntentStatus =
  | "created"
  | "pending"
  | "authorized"
  | "paid"
  | "failed"
  | "cancelled"
  | "expired";

export interface PaymentProviderCredential {
  providerKey: string;
  baseUrl: string;
  token: string;
  webhookSecret: string;
}

export interface CreatePaymentIntentRequest {
  organizationId: string;
  providerKey: string;
  idempotencyKey: string;
  amount: number;
  currency: string;
  description: string;
  returnUrl: string;
}

export interface CreatedPaymentIntent {
  providerIntentId: string;
  checkoutUrl: string;
  status: PaymentIntentStatus;
  expiresAt: string;
}

export interface NormalizedPaymentEvent {
  eventId: string;
  providerIntentId: string;
  eventType: string;
  status: PaymentIntentStatus;
  receipt?: { providerReceiptId: string; documentUrl?: string; issuedAt: string };
  chargeback?: { providerCaseId: string; amount: number; currency: string;
    status: "opened" | "evidence_due" | "won" | "lost" | "closed";
    evidenceDueAt?: string };
}

export interface NormalizedSettlement {
  providerKey: string; settlementId: string; currency: string;
  grossAmount: number; feeAmount: number; taxAmount: number; netAmount: number;
  settledAt: string; lines: Array<{ transactionId: string; providerIntentId: string;
    grossAmount: number; feeAmount: number; taxAmount: number; netAmount: number; currency: string }>;
}

export type PaymentCredentialResolver = (
  organizationId: string,
  providerKey: string,
) => PaymentProviderCredential | Promise<PaymentProviderCredential>;

const statuses = new Set<PaymentIntentStatus>([
  "created", "pending", "authorized", "paid", "failed", "cancelled", "expired",
]);

function record(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(message);
  return value as Record<string, unknown>;
}

function requiredString(value: unknown, message: string) {
  if (typeof value !== "string" || !value.trim()) throw new Error(message);
  return value;
}

export function normalizePaymentEvent(payload: unknown): NormalizedPaymentEvent {
  const value = record(payload, "El webhook de pago no es un objeto válido.");
  const status = requiredString(value.status, "El webhook no contiene estado.") as PaymentIntentStatus;
  if (!statuses.has(status)) throw new Error("El webhook contiene un estado desconocido.");
  let receipt: NormalizedPaymentEvent["receipt"];
  let chargeback: NormalizedPaymentEvent["chargeback"];
  if (value.receipt !== undefined && value.receipt !== null) {
    const source = record(value.receipt, "El comprobante del webhook no es válido.");
    receipt = {
      providerReceiptId: requiredString(source.id, "El comprobante no contiene id."),
      issuedAt: requiredString(source.issuedAt, "El comprobante no contiene fecha."),
      documentUrl: typeof source.documentUrl === "string" ? source.documentUrl : undefined,
    };
  }
  if (value.chargeback !== undefined && value.chargeback !== null) {
    const source = record(value.chargeback, "El contracargo del webhook no es válido.");
    const chargebackStatus = requiredString(
      source.status,
      "El contracargo no contiene estado.",
    ) as NonNullable<NormalizedPaymentEvent["chargeback"]>["status"];
    if (!["opened", "evidence_due", "won", "lost", "closed"].includes(chargebackStatus)) {
      throw new Error("El contracargo contiene un estado desconocido.");
    }
    const amount = Number(source.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("El contracargo no contiene importe válido.");
    chargeback = { providerCaseId: requiredString(source.id, "El contracargo no contiene id."),
      amount, currency: requiredString(source.currency, "El contracargo no contiene moneda."),
      status: chargebackStatus,
      evidenceDueAt: typeof source.evidenceDueAt === "string" ? source.evidenceDueAt : undefined };
  }
  return {
    eventId: requiredString(value.eventId, "El webhook no contiene eventId."),
    providerIntentId: requiredString(value.intentId, "El webhook no contiene intentId."),
    eventType: requiredString(value.type, "El webhook no contiene tipo."),
    status,
    receipt,
    chargeback,
  };
}

function validateCredential(
  credential: PaymentProviderCredential | undefined,
  providerKey: string,
) {
  if (!credential) throw new Error("La credencial de la pasarela no es válida.");
  let url: URL;
  try { url = new URL(credential.baseUrl); } catch { throw new Error("La pasarela tiene una URL inválida."); }
  if (credential.providerKey !== providerKey || url.protocol !== "https:"
      || url.username || url.password || credential.token.length < 8
      || credential.webhookSecret.length < 16) {
    throw new Error("La credencial de la pasarela no es válida.");
  }
  return { ...credential, baseUrl: url.toString() };
}

export function configuredPaymentCredential(
  organizationId: string,
  providerKey: string,
): PaymentProviderCredential {
  const raw = Deno.env.get("PAYMENT_PROVIDER_CREDENTIALS");
  if (!raw) throw new Error("La organización no tiene una pasarela configurada.");
  let values: Record<string, PaymentProviderCredential>;
  try { values = JSON.parse(raw); } catch { throw new Error("PAYMENT_PROVIDER_CREDENTIALS no contiene JSON válido."); }
  return validateCredential(values[organizationId], providerKey);
}

export async function createPaymentIntent(
  request: CreatePaymentIntentRequest,
  resolveCredential: PaymentCredentialResolver = configuredPaymentCredential,
  transport: typeof fetch = fetch,
): Promise<CreatedPaymentIntent> {
  let returnUrl: URL;
  try { returnUrl = new URL(request.returnUrl); } catch { throw new Error("La URL de retorno no es válida."); }
  if (!Number.isFinite(request.amount) || request.amount <= 0
      || request.idempotencyKey.trim().length < 8
      || request.description.length > 500 || returnUrl.protocol !== "https:") {
    throw new Error("La solicitud del intento de pago no es válida.");
  }
  const credential = validateCredential(
    await resolveCredential(request.organizationId, request.providerKey),
    request.providerKey,
  );
  if (credential.providerKey !== "http-payments-v1") {
    throw new Error(`Pasarela no soportada: ${credential.providerKey}.`);
  }
  const response = await transport(new URL("/v1/payment-intents", credential.baseUrl), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${credential.token}`,
      "Content-Type": "application/json",
      "Idempotency-Key": request.idempotencyKey,
    },
    body: JSON.stringify({
      amount: request.amount,
      currency: request.currency,
      description: request.description,
      returnUrl: returnUrl.toString(),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`La pasarela respondió ${response.status}.`);
  const value = record(payload, "La pasarela devolvió una respuesta inválida.");
  const status = requiredString(value.status, "La pasarela no devolvió estado.") as PaymentIntentStatus;
  if (!statuses.has(status)) throw new Error("La pasarela devolvió un estado desconocido.");
  const checkoutUrl = requiredString(value.checkoutUrl, "La pasarela no devolvió checkoutUrl.");
  if (new URL(checkoutUrl).protocol !== "https:") throw new Error("La URL de pago no usa HTTPS.");
  return {
    providerIntentId: requiredString(value.intentId, "La pasarela no devolvió intentId."),
    checkoutUrl,
    status,
    expiresAt: requiredString(value.expiresAt, "La pasarela no devolvió vencimiento."),
  };
}

export async function createProviderRefund(input: {
  organizationId: string; providerKey: string; providerIntentId: string;
  refundId: string; amount: number; currency: string; reason: string;
}, resolveCredential: PaymentCredentialResolver = configuredPaymentCredential,
transport: typeof fetch = fetch): Promise<string> {
  if (!Number.isFinite(input.amount) || input.amount <= 0
      || input.refundId.trim().length < 8 || input.reason.trim().length < 10) {
    throw new Error("La solicitud de devolución no es válida.");
  }
  const credential = validateCredential(
    await resolveCredential(input.organizationId, input.providerKey), input.providerKey);
  if (credential.providerKey !== "http-payments-v1") throw new Error("Pasarela no soportada.");
  const response = await transport(new URL("/v1/refunds", credential.baseUrl), {
    method: "POST", headers: { Authorization: `Bearer ${credential.token}`,
      "Content-Type": "application/json", "Idempotency-Key": input.refundId },
    body: JSON.stringify({ intentId: input.providerIntentId, amount: input.amount,
      currency: input.currency, reason: input.reason }),
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`La pasarela respondió ${response.status}.`);
  return requiredString(record(payload, "Respuesta de devolución inválida.").refundId,
    "La pasarela no devolvió refundId.");
}

function amount(value: unknown, label: string, allowZero = true) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || (!allowZero && parsed === 0)) {
    throw new Error(`La liquidación no contiene ${label} válido.`);
  }
  return parsed;
}

export function normalizeSettlement(payload: unknown): NormalizedSettlement {
  const value = record(payload, "La liquidación no es válida.");
  if (!Array.isArray(value.lines) || !value.lines.length) throw new Error("La liquidación no contiene movimientos.");
  const lines = value.lines.map((item) => {
    const line = record(item, "La línea de liquidación no es válida.");
    const grossAmount = amount(line.grossAmount, "importe bruto");
    const feeAmount = amount(line.feeAmount ?? 0, "comisión");
    const taxAmount = amount(line.taxAmount ?? 0, "impuesto");
    const netAmount = amount(line.netAmount, "importe neto");
    if (Math.abs(netAmount - (grossAmount - feeAmount - taxAmount)) > .0001) {
      throw new Error("La línea de liquidación no cuadra.");
    }
    return { transactionId: requiredString(line.transactionId, "Falta transactionId."),
      providerIntentId: requiredString(line.intentId, "Falta intentId."), grossAmount,
      feeAmount, taxAmount, netAmount, currency: requiredString(line.currency, "Falta moneda.") };
  });
  const grossAmount = amount(value.grossAmount, "total bruto");
  const feeAmount = amount(value.feeAmount ?? 0, "total de comisiones");
  const taxAmount = amount(value.taxAmount ?? 0, "total de impuestos");
  const netAmount = amount(value.netAmount, "total neto");
  if (Math.abs(netAmount - (grossAmount - feeAmount - taxAmount)) > .0001
      || Math.abs(grossAmount - lines.reduce((sum, line) => sum + line.grossAmount, 0)) > .0001) {
    throw new Error("La liquidación no cuadra con sus movimientos.");
  }
  return { providerKey: requiredString(value.providerKey, "Falta providerKey."),
    settlementId: requiredString(value.settlementId, "Falta settlementId."),
    currency: requiredString(value.currency, "Falta moneda."), grossAmount, feeAmount,
    taxAmount, netAmount, settledAt: requiredString(value.settledAt, "Falta fecha."), lines };
}

export async function fetchProviderSettlements(input: { organizationId: string; providerKey: string;
  since: string }, resolveCredential: PaymentCredentialResolver = configuredPaymentCredential,
transport: typeof fetch = fetch): Promise<NormalizedSettlement[]> {
  const credential = validateCredential(await resolveCredential(input.organizationId, input.providerKey), input.providerKey);
  const url = new URL("/v1/settlements", credential.baseUrl); url.searchParams.set("since", input.since);
  const response = await transport(url, { headers: { Authorization: `Bearer ${credential.token}` },
    signal: AbortSignal.timeout(30_000) });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`La pasarela respondió ${response.status}.`);
  const value = record(payload, "Respuesta de liquidaciones inválida.");
  if (!Array.isArray(value.settlements)) throw new Error("Respuesta de liquidaciones inválida.");
  return value.settlements.map(normalizeSettlement);
}
