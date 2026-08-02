export interface ExternalProviderJob {
  organization_id: string;
  provider_key: string;
  currency: string;
  date_from: string;
  date_to: string;
}

export interface ExternalProviderCredential {
  providerKey: string;
  baseUrl: string;
  token: string;
  credentialVersion?: string;
  expiresAt?: string;
  dataRegion?: string;
}

export interface ExternalProviderAdapter<T> {
  path: string;
  normalize(payload: unknown, currency: string): T[];
}

export type ExternalProviderCredentialResolver = (
  organizationId: string,
) =>
  | ExternalProviderCredential
  | Promise<ExternalProviderCredential>;

export type ExternalProviderTransport = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface ExternalProviderRuntimeOptions<T> {
  providerLabel: string;
  adapters: Readonly<Record<string, ExternalProviderAdapter<T>>>;
  resolveCredential: ExternalProviderCredentialResolver;
  fetch?: ExternalProviderTransport;
  timeoutMilliseconds?: number;
  maximumResponseBytes?: number;
}

export class ExternalProviderError extends Error {
  constructor(
    public readonly code:
      | "unsupported_provider"
      | "invalid_credential"
      | "provider_unavailable"
      | "provider_rejected"
      | "response_too_large"
      | "invalid_response",
    message: string,
    public readonly retriable: boolean,
    public readonly status: number | null = null,
  ) {
    super(message);
    this.name = "ExternalProviderError";
  }
}

function boundedInteger(
  value: number | undefined,
  fallback: number,
  minimum: number,
  maximum: number,
  name: string,
): number {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || result < minimum || result > maximum) {
    throw new TypeError(`${name} debe estar entre ${minimum} y ${maximum}.`);
  }
  return result;
}

function validatedCredential(
  value: ExternalProviderCredential,
  expectedProvider: string,
  label: string,
): ExternalProviderCredential {
  if (
    !value ||
    typeof value.providerKey !== "string" ||
    typeof value.baseUrl !== "string" ||
    typeof value.token !== "string" ||
    value.providerKey !== expectedProvider ||
    value.token.trim().length < 8 ||
    value.token.length > 16_384
  ) {
    throw new ExternalProviderError(
      "invalid_credential",
      `La credencial ${label} no corresponde al adaptador solicitado.`,
      false,
    );
  }
  let url: URL;
  try {
    url = new URL(value.baseUrl);
  } catch {
    throw new ExternalProviderError(
      "invalid_credential",
      `La credencial ${label} contiene una URL inválida.`,
      false,
    );
  }
  if (
    url.protocol !== "https:" ||
    url.username !== "" ||
    url.password !== "" ||
    url.search !== "" ||
    url.hash !== ""
  ) {
    throw new ExternalProviderError(
      "invalid_credential",
      `El gateway ${label} debe usar una URL HTTPS sin credenciales.`,
      false,
    );
  }
  return { ...value, baseUrl: url.toString() };
}

export async function readBoundedJsonResponse(
  response: Response,
  maximumBytes: number,
  label: string,
): Promise<unknown> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (
    Number.isFinite(declaredLength) &&
    declaredLength > maximumBytes
  ) {
    throw new ExternalProviderError(
      "response_too_large",
      `La respuesta ${label} supera el límite permitido.`,
      false,
      response.status,
    );
  }
  if (!response.body) {
    throw new ExternalProviderError(
      "invalid_response",
      `El gateway ${label} devolvió una respuesta vacía.`,
      false,
      response.status,
    );
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      bytes += result.value.byteLength;
      if (bytes > maximumBytes) {
        await reader.cancel();
        throw new ExternalProviderError(
          "response_too_large",
          `La respuesta ${label} supera el límite permitido.`,
          false,
          response.status,
        );
      }
      chunks.push(result.value);
    }
  } catch (error) {
    if (error instanceof ExternalProviderError) throw error;
    throw new ExternalProviderError(
      "provider_unavailable",
      `La respuesta del gateway ${label} se interrumpió.`,
      true,
      response.status,
    );
  } finally {
    reader.releaseLock();
  }
  const payload = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    payload.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(payload));
  } catch {
    throw new ExternalProviderError(
      "invalid_response",
      `El gateway ${label} no devolvió JSON válido.`,
      false,
      response.status,
    );
  }
}

export function createExternalProviderFetcher<T>(
  options: ExternalProviderRuntimeOptions<T>,
): (job: ExternalProviderJob) => Promise<T[]> {
  const timeout = boundedInteger(
    options.timeoutMilliseconds,
    30_000,
    1_000,
    120_000,
    "timeoutMilliseconds",
  );
  const maximumBytes = boundedInteger(
    options.maximumResponseBytes,
    2_097_152,
    1_024,
    10_485_760,
    "maximumResponseBytes",
  );
  const transport = options.fetch ?? globalThis.fetch.bind(globalThis);
  const label = options.providerLabel.trim();
  if (!label || label.length > 40) {
    throw new TypeError("providerLabel debe tener entre 1 y 40 caracteres.");
  }

  return async (job) => {
    const adapter = options.adapters[job.provider_key];
    if (
      !adapter ||
      !adapter.path.startsWith("/") ||
      adapter.path.startsWith("//") ||
      adapter.path.includes("\\")
    ) {
      throw new ExternalProviderError(
        "unsupported_provider",
        `Adaptador ${label} no soportado.`,
        false,
      );
    }
    let rawCredential: ExternalProviderCredential;
    try {
      rawCredential = await options.resolveCredential(job.organization_id);
    } catch (error) {
      if (error instanceof ExternalProviderError) throw error;
      throw new ExternalProviderError(
        "invalid_credential",
        `No se pudo resolver la credencial ${label}.`,
        false,
      );
    }
    const credential = validatedCredential(
      rawCredential,
      job.provider_key,
      label,
    );
    const url = new URL(adapter.path, credential.baseUrl);
    if (url.origin !== new URL(credential.baseUrl).origin) {
      throw new ExternalProviderError(
        "unsupported_provider",
        `Adaptador ${label} no soportado.`,
        false,
      );
    }
    url.searchParams.set("from", job.date_from);
    url.searchParams.set("to", job.date_to);

    let response: Response;
    try {
      response = await transport(url, {
        headers: {
          Authorization: `Bearer ${credential.token}`,
          Accept: "application/json",
        },
        redirect: "error",
        signal: AbortSignal.timeout(timeout),
      });
    } catch {
      throw new ExternalProviderError(
        "provider_unavailable",
        `No se pudo contactar el gateway ${label}.`,
        true,
      );
    }
    if (!response.ok) {
      const retriable =
        response.status === 408 ||
        response.status === 429 ||
        response.status >= 500;
      throw new ExternalProviderError(
        "provider_rejected",
        `El gateway ${label} respondió ${response.status}.`,
        retriable,
        response.status,
      );
    }
    const payload = await readBoundedJsonResponse(
      response,
      maximumBytes,
      label,
    );
    try {
      return adapter.normalize(payload, job.currency);
    } catch {
      throw new ExternalProviderError(
        "invalid_response",
        `El gateway ${label} devolvió un contrato inválido.`,
        false,
        response.status,
      );
    }
  };
}
