import {
  ExternalProviderError,
  type ExternalProviderCredential,
  type ExternalProviderCredentialResolver,
  type ExternalProviderTransport,
} from "../../../shared/external-provider-runtime.ts";
import {
  createCredentialBrokerResolver,
  type ProviderIntegrationKind,
} from "../../../shared/provider-credential-broker.ts";

export interface ConfiguredCredentialResolverOptions {
  integrationKind: ProviderIntegrationKind;
  legacyEnvironmentName: string;
  legacyLabel: string;
  environment: (name: string) => string | undefined;
  fetch?: ExternalProviderTransport;
  now?: () => Date;
}

export function createConfiguredCredentialResolver(
  options: ConfiguredCredentialResolverOptions,
): ExternalProviderCredentialResolver {
  let brokerConfiguration = "";
  let brokerResolver: ExternalProviderCredentialResolver | undefined;

  return async (organizationId) => {
    const endpoint = options.environment("PROVIDER_CREDENTIAL_BROKER_URL");
    const token = options.environment("PROVIDER_CREDENTIAL_BROKER_TOKEN");
    const dataRegion = options.environment("COBRACLARO_DATA_REGION");
    const hasBrokerConfiguration = Boolean(endpoint || token || dataRegion);
    if (hasBrokerConfiguration) {
      if (!endpoint || !token || !dataRegion) {
        throw new ExternalProviderError(
          "invalid_credential",
          "La configuración del broker de credenciales está incompleta.",
          false,
        );
      }
      const configuration = JSON.stringify([endpoint, token, dataRegion]);
      if (!brokerResolver || configuration !== brokerConfiguration) {
        brokerResolver = createCredentialBrokerResolver({
          endpoint,
          brokerToken: token,
          dataRegion,
          integrationKind: options.integrationKind,
          fetch: options.fetch,
          now: options.now,
        });
        brokerConfiguration = configuration;
      }
      return brokerResolver(organizationId);
    }

    const raw = options.environment(options.legacyEnvironmentName);
    if (!raw) {
      throw new ExternalProviderError(
        "invalid_credential",
        `Falta ${options.legacyEnvironmentName}.`,
        false,
      );
    }
    let parsed: Record<string, ExternalProviderCredential>;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ExternalProviderError(
        "invalid_credential",
        `${options.legacyEnvironmentName} no contiene JSON válido.`,
        false,
      );
    }
    const credential = parsed[organizationId];
    if (
      !credential ||
      typeof credential.providerKey !== "string" ||
      typeof credential.baseUrl !== "string" ||
      typeof credential.token !== "string"
    ) {
      throw new ExternalProviderError(
        "invalid_credential",
        `La organización no tiene credenciales ${options.legacyLabel}.`,
        false,
      );
    }
    return credential;
  };
}
