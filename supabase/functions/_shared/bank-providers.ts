import {
  normalizeBankBatchCore,
  type NormalizedBankMovementCore,
} from "../../../shared/bank-normalization.ts";
import {
  createExternalProviderFetcher,
  type ExternalProviderAdapter,
  type ExternalProviderCredentialResolver,
  type ExternalProviderTransport,
} from "../../../shared/external-provider-runtime.ts";
import { createConfiguredCredentialResolver } from "./provider-credential-resolver.ts";

export interface BankSyncJob {
  job_id: string;
  organization_id: string;
  provider_key: string;
  currency: string;
  date_from: string;
  date_to: string;
}

export interface BankMovementFetcherOptions {
  resolveCredential: ExternalProviderCredentialResolver;
  fetch?: ExternalProviderTransport;
  adapters?: Readonly<
    Record<string, ExternalProviderAdapter<NormalizedBankMovementCore>>
  >;
  timeoutMilliseconds?: number;
  maximumResponseBytes?: number;
}

export const bankProviderAdapters = {
  "bank-open-finance-v1": {
    path: "/v1/movements",
    normalize: normalizeBankBatchCore,
  },
  "bank-aggregator-v1": {
    path: "/v1/movements",
    normalize: normalizeBankBatchCore,
  },
} satisfies Readonly<
  Record<string, ExternalProviderAdapter<NormalizedBankMovementCore>>
>;

export function createBankMovementFetcher(
  options: BankMovementFetcherOptions,
) {
  const fetcher = createExternalProviderFetcher({
    providerLabel: "bancario",
    adapters: options.adapters ?? bankProviderAdapters,
    resolveCredential: options.resolveCredential,
    fetch: options.fetch,
    timeoutMilliseconds: options.timeoutMilliseconds,
    maximumResponseBytes: options.maximumResponseBytes,
  });
  return (job: BankSyncJob) => fetcher(job);
}

const configuredCredentialResolver = createConfiguredCredentialResolver({
  integrationKind: "bank",
  legacyEnvironmentName: "BANK_PROVIDER_CREDENTIALS",
  legacyLabel: "bancarias",
  environment: (name) => Deno.env.get(name),
});

export const fetchBankMovements = createBankMovementFetcher({
  resolveCredential: configuredCredentialResolver,
});
