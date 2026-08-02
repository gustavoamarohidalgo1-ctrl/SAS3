import { describe, expect, it, vi } from "vitest";
import {
  createBankMovementFetcher,
  type BankSyncJob,
} from "./bank-providers";
import {
  createTaxDocumentFetcher,
  type TaxSyncJob,
} from "./tax-providers";
import type { ExternalProviderTransport } from "../../../shared/external-provider-runtime";
import { createConfiguredCredentialResolver } from "./provider-credential-resolver";

const bankJob: BankSyncJob = {
  job_id: "bank-job-1",
  organization_id: "organization-1",
  provider_key: "bank-open-finance-v1",
  currency: "PEN",
  date_from: "2026-07-01",
  date_to: "2026-07-27",
};

const taxJob: TaxSyncJob = {
  job_id: "tax-job-1",
  organization_id: "organization-1",
  provider_key: "tax-pe-v1",
  currency: "PEN",
  date_from: "2026-07-01",
  date_to: "2026-07-27",
};

describe("replaceable bank and tax provider boundaries", () => {
  it("normaliza el proveedor bancario al contrato canónico", async () => {
    const fetch = vi.fn<ExternalProviderTransport>().mockResolvedValue(
      Response.json({
        movements: [{
          externalId: "movement-1",
          occurredAt: "2026-07-20T14:00:00Z",
          amount: 250.5,
          currency: "PEN",
          direction: "credit",
          reference: "invoice-1",
        }],
      }),
    );
    const gateway = createBankMovementFetcher({
      resolveCredential: () => ({
        providerKey: "bank-open-finance-v1",
        baseUrl: "https://bank.example",
        token: "bank-secret",
      }),
      fetch,
    });
    await expect(gateway(bankJob)).resolves.toEqual([{
      externalId: "movement-1",
      occurredAt: "2026-07-20T14:00:00Z",
      amount: 250.5,
      currency: "PEN",
      direction: "credit",
      reference: "invoice-1",
    }]);
  });

  it("normaliza el proveedor tributario al staging canónico", async () => {
    const fetch = vi.fn<ExternalProviderTransport>().mockResolvedValue(
      Response.json({
        documents: [{
          externalId: "document-1",
          clientTaxId: "20123456789",
          number: "F001-10",
          issuedAt: "2026-07-01",
          dueAt: "2026-07-31",
          currency: "PEN",
          amount: 400,
        }],
      }),
    );
    const gateway = createTaxDocumentFetcher({
      resolveCredential: () => ({
        providerKey: "tax-pe-v1",
        baseUrl: "https://tax.example",
        token: "tax-secret",
      }),
      fetch,
    });
    await expect(gateway(taxJob)).resolves.toEqual([{
      externalId: "document-1",
      clientTaxId: "20123456789",
      number: "F001-10",
      issuedAt: "2026-07-01",
      dueAt: "2026-07-31",
      currency: "PEN",
      amount: 400,
    }]);
  });

  it("acepta un adaptador nuevo por composición sin cambiar el worker", async () => {
    const fetch = vi.fn<ExternalProviderTransport>().mockResolvedValue(
      Response.json({ entries: [{ id: "alternative-1" }] }),
    );
    const gateway = createBankMovementFetcher({
      adapters: {
        "bank-next-v1": {
          path: "/movements",
          normalize: (payload) => [{
            externalId: (payload as { entries: Array<{ id: string }> })
              .entries[0].id,
            occurredAt: "2026-07-20T14:00:00Z",
            amount: 10,
            currency: "PEN",
            direction: "credit",
            reference: "",
          }],
        },
      },
      resolveCredential: () => ({
        providerKey: "bank-next-v1",
        baseUrl: "https://next-bank.example",
        token: "next-secret",
      }),
      fetch,
    });
    await expect(gateway({
      ...bankJob,
      provider_key: "bank-next-v1",
    })).resolves.toMatchObject([{ externalId: "alternative-1" }]);
  });

  it("usa una rotación del broker en el siguiente trabajo sin reiniciar", async () => {
    let version = 0;
    const providerAuthorizations: string[] = [];
    const fetch = vi.fn<ExternalProviderTransport>().mockImplementation(
      async (input, init) => {
        const url = String(input);
        if (url.startsWith("https://secrets.example/")) {
          version += 1;
          return Response.json({
            credential: {
              providerKey: "bank-open-finance-v1",
              baseUrl: "https://bank.example",
              token: `rotated-provider-secret-${version}`,
              credentialVersion: `version-${version}`,
              expiresAt: "2026-07-27T14:00:00.000Z",
              dataRegion: "south-america-west",
            },
          });
        }
        providerAuthorizations.push(
          (init?.headers as Record<string, string>).Authorization,
        );
        return Response.json({ movements: [] });
      },
    );
    const values: Record<string, string> = {
      PROVIDER_CREDENTIAL_BROKER_URL:
        "https://secrets.example/v1/provider-credentials:resolve",
      PROVIDER_CREDENTIAL_BROKER_TOKEN: "broker-workload-token",
      COBRACLARO_DATA_REGION: "south-america-west",
    };
    const gateway = createBankMovementFetcher({
      resolveCredential: createConfiguredCredentialResolver({
        integrationKind: "bank",
        legacyEnvironmentName: "BANK_PROVIDER_CREDENTIALS",
        legacyLabel: "bancarias",
        environment: (name) => values[name],
        fetch,
        now: () => new Date("2026-07-27T12:00:00.000Z"),
      }),
      fetch,
    });

    await gateway(bankJob);
    await gateway(bankJob);
    expect(providerAuthorizations).toEqual([
      "Bearer rotated-provider-secret-1",
      "Bearer rotated-provider-secret-2",
    ]);
  });

  it.each([
    [408, true],
    [429, true],
    [503, true],
    [400, false],
  ])(
    "clasifica HTTP %i del sandbox sin duplicar el trabajo",
    async (status, retriable) => {
      const fetch = vi.fn<ExternalProviderTransport>().mockResolvedValue(
        new Response("{}", { status }),
      );
      const gateway = createTaxDocumentFetcher({
        resolveCredential: () => ({
          providerKey: "tax-pe-v1",
          baseUrl: "https://sandbox.tax.example",
          token: "sandbox-secret",
        }),
        fetch,
      });

      await expect(gateway(taxJob)).rejects.toMatchObject({
        code: "provider_rejected",
        retriable,
        status,
      });
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it("rechaza un contrato sandbox incompleto sin persistir resultados", async () => {
    const gateway = createBankMovementFetcher({
      resolveCredential: () => ({
        providerKey: "bank-open-finance-v1",
        baseUrl: "https://sandbox.bank.example",
        token: "sandbox-secret",
      }),
      fetch: async () => Response.json({
        movements: [{ externalId: "movement-without-required-fields" }],
      }),
    });

    await expect(gateway(bankJob)).rejects.toMatchObject({
      code: "invalid_response",
      retriable: false,
    });
  });
});
