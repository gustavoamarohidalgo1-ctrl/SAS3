import { describe, expect, it, vi } from "vitest";
import type { ExternalProviderTransport } from "../../../shared/external-provider-runtime";
import { createConfiguredCredentialResolver } from "./provider-credential-resolver";

function environment(values: Record<string, string | undefined>) {
  return (name: string) => values[name];
}

describe("configured provider credential resolver", () => {
  it("usa broker cuando está completamente configurado", async () => {
    const fetch = vi.fn<ExternalProviderTransport>().mockResolvedValue(
      Response.json({
        credential: {
          providerKey: "tax-pe-v1",
          baseUrl: "https://tax.example",
          token: "provider-secret",
          credentialVersion: "rotation-2",
          expiresAt: "2026-07-27T14:00:00.000Z",
          dataRegion: "south-america-west",
        },
      }),
    );
    const resolve = createConfiguredCredentialResolver({
      integrationKind: "tax",
      legacyEnvironmentName: "TAX_PROVIDER_CREDENTIALS",
      legacyLabel: "tributarias",
      environment: environment({
        PROVIDER_CREDENTIAL_BROKER_URL:
          "https://secrets.example/v1/provider-credentials:resolve",
        PROVIDER_CREDENTIAL_BROKER_TOKEN: "broker-workload-token",
        COBRACLARO_DATA_REGION: "south-america-west",
        TAX_PROVIDER_CREDENTIALS: "must-not-be-used",
      }),
      fetch,
      now: () => new Date("2026-07-27T12:00:00.000Z"),
    });
    await expect(resolve("organization-1")).resolves.toMatchObject({
      providerKey: "tax-pe-v1",
      credentialVersion: "rotation-2",
    });
  });

  it("falla cerrada ante configuración parcial sin usar el fallback", async () => {
    const resolve = createConfiguredCredentialResolver({
      integrationKind: "bank",
      legacyEnvironmentName: "BANK_PROVIDER_CREDENTIALS",
      legacyLabel: "bancarias",
      environment: environment({
        PROVIDER_CREDENTIAL_BROKER_URL: "https://secrets.example/resolve",
        BANK_PROVIDER_CREDENTIALS: JSON.stringify({
          "organization-1": {
            providerKey: "bank-open-finance-v1",
            baseUrl: "https://bank.example",
            token: "legacy-secret",
          },
        }),
      }),
    });
    await expect(resolve("organization-1")).rejects.toMatchObject({
      code: "invalid_credential",
      retriable: false,
      message: "La configuración del broker de credenciales está incompleta.",
    });
  });

  it("conserva el JSON como adaptador explícito de transición", async () => {
    const resolve = createConfiguredCredentialResolver({
      integrationKind: "bank",
      legacyEnvironmentName: "BANK_PROVIDER_CREDENTIALS",
      legacyLabel: "bancarias",
      environment: environment({
        BANK_PROVIDER_CREDENTIALS: JSON.stringify({
          "organization-1": {
            providerKey: "bank-open-finance-v1",
            baseUrl: "https://bank.example",
            token: "legacy-secret",
          },
        }),
      }),
    });
    await expect(resolve("organization-1")).resolves.toEqual({
      providerKey: "bank-open-finance-v1",
      baseUrl: "https://bank.example",
      token: "legacy-secret",
    });
  });
});
