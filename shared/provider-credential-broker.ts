import {
  ExternalProviderError,
  readBoundedJsonResponse,
  type ExternalProviderCredential,
  type ExternalProviderCredentialResolver,
  type ExternalProviderTransport,
} from "./external-provider-runtime";

export type ProviderIntegrationKind = "bank" | "tax" | "message-template";

export interface CredentialBrokerResolverOptions {
  endpoint: string;
  brokerToken: string;
  dataRegion: string;
  integrationKind: ProviderIntegrationKind;
  fetch?: ExternalProviderTransport;
  now?: () => Date;
  timeoutMilliseconds?: number;
}

interface CredentialBrokerEnvelope {
  credential?: unknown;
}

function safeIdentifier(
  value: string,
  name: string,
  minimum: number,
  maximum: number,
): string {
  const normalized = value.trim();
  if (
    normalized.length < minimum ||
    normalized.length > maximum ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(normalized)
  ) {
    throw new TypeError(`${name} no es válido.`);
  }
  return normalized;
}

function brokerEndpoint(value: string): string {
  let endpoint: URL;
  try {
    endpoint = new URL(value);
  } catch {
    throw new TypeError("La URL del broker de credenciales no es válida.");
  }
  if (
    endpoint.protocol !== "https:" ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  ) {
    throw new TypeError(
      "El broker de credenciales debe usar HTTPS sin credenciales.",
    );
  }
  return endpoint.toString();
}

function parsedCredential(
  envelope: CredentialBrokerEnvelope,
  expectedRegion: string,
  now: Date,
): ExternalProviderCredential {
  const value = envelope.credential;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ExternalProviderError(
      "invalid_credential",
      "El broker no devolvió una credencial válida.",
      false,
    );
  }
  const credential = value as Record<string, unknown>;
  if (
    typeof credential.providerKey !== "string" ||
    typeof credential.baseUrl !== "string" ||
    typeof credential.token !== "string" ||
    typeof credential.credentialVersion !== "string" ||
    typeof credential.expiresAt !== "string" ||
    credential.dataRegion !== expectedRegion ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/u.test(
      credential.credentialVersion,
    )
  ) {
    throw new ExternalProviderError(
      "invalid_credential",
      "El broker devolvió metadata de credencial incompatible.",
      false,
    );
  }
  const expiresAt = Date.parse(credential.expiresAt);
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/u
      .test(credential.expiresAt) ||
    Number.isNaN(expiresAt) ||
    expiresAt <= now.getTime() + 30_000
  ) {
    throw new ExternalProviderError(
      "invalid_credential",
      "El broker devolvió una credencial vencida o próxima a vencer.",
      false,
    );
  }
  return {
    providerKey: credential.providerKey,
    baseUrl: credential.baseUrl,
    token: credential.token,
    credentialVersion: credential.credentialVersion,
    expiresAt: credential.expiresAt,
    dataRegion: expectedRegion,
  };
}

export function createCredentialBrokerResolver(
  options: CredentialBrokerResolverOptions,
): ExternalProviderCredentialResolver {
  const endpoint = brokerEndpoint(options.endpoint);
  const brokerToken = options.brokerToken.trim();
  if (brokerToken.length < 16 || brokerToken.length > 16_384) {
    throw new TypeError("El token del broker de credenciales no es válido.");
  }
  const dataRegion = safeIdentifier(
    options.dataRegion,
    "dataRegion",
    3,
    80,
  );
  if (!["south-america-west", "north-america"].includes(dataRegion)) {
    throw new TypeError("dataRegion no pertenece al contrato regional.");
  }
  const timeout = options.timeoutMilliseconds ?? 5_000;
  if (!Number.isSafeInteger(timeout) || timeout < 500 || timeout > 30_000) {
    throw new TypeError(
      "timeoutMilliseconds debe estar entre 500 y 30000.",
    );
  }
  const transport = options.fetch ?? globalThis.fetch.bind(globalThis);
  const clock = options.now ?? (() => new Date());

  return async (organizationId) => {
    const organization = safeIdentifier(
      organizationId,
      "organizationId",
      8,
      128,
    );
    let response: Response;
    try {
      response = await transport(endpoint, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(timeout),
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${brokerToken}`,
        },
        body: JSON.stringify({
          organizationId: organization,
          integrationKind: options.integrationKind,
          dataRegion,
        }),
      });
    } catch {
      throw new ExternalProviderError(
        "provider_unavailable",
        "No se pudo contactar el broker de credenciales.",
        true,
      );
    }
    if (!response.ok) {
      const retriable =
        response.status === 408 ||
        response.status === 429 ||
        response.status >= 500;
      throw new ExternalProviderError(
        retriable ? "provider_unavailable" : "invalid_credential",
        retriable
          ? "El broker de credenciales no está disponible."
          : "El broker rechazó la resolución de credenciales.",
        retriable,
        response.status,
      );
    }
    const payload = await readBoundedJsonResponse(
      response,
      32_768,
      "de credenciales",
    ) as CredentialBrokerEnvelope;
    return parsedCredential(payload, dataRegion, clock());
  };
}
