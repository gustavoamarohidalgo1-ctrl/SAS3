import {
  normalizeTaxBatchCore,
  type NormalizedTaxDocumentCore,
} from "../../../shared/tax-normalization.ts";
import {
  createExternalProviderFetcher,
  type ExternalProviderAdapter,
  type ExternalProviderCredentialResolver,
  type ExternalProviderTransport,
} from "../../../shared/external-provider-runtime.ts";
import { createConfiguredCredentialResolver } from "./provider-credential-resolver.ts";

export interface TaxSyncJob {
  job_id: string;
  organization_id: string;
  provider_key: string;
  currency: string;
  date_from: string;
  date_to: string;
}

export interface TaxDocumentFetcherOptions {
  resolveCredential: ExternalProviderCredentialResolver;
  fetch?: ExternalProviderTransport;
  adapters?: Readonly<
    Record<string, ExternalProviderAdapter<NormalizedTaxDocumentCore>>
  >;
  timeoutMilliseconds?: number;
  maximumResponseBytes?: number;
}

export const taxProviderAdapters = {
  "tax-pe-v1": { path: "/v1/receivables", normalize: normalizeTaxBatchCore },
  "tax-co-v1": { path: "/v1/receivables", normalize: normalizeTaxBatchCore },
  "tax-ec-v1": { path: "/v1/receivables", normalize: normalizeTaxBatchCore },
  "tax-cl-v1": { path: "/v1/receivables", normalize: normalizeTaxBatchCore },
  "tax-mx-v1": { path: "/v1/receivables", normalize: normalizeTaxBatchCore },
} satisfies Readonly<
  Record<string, ExternalProviderAdapter<NormalizedTaxDocumentCore>>
>;

export function createTaxDocumentFetcher(
  options: TaxDocumentFetcherOptions,
) {
  const fetcher = createExternalProviderFetcher({
    providerLabel: "tributario",
    adapters: options.adapters ?? taxProviderAdapters,
    resolveCredential: options.resolveCredential,
    fetch: options.fetch,
    timeoutMilliseconds: options.timeoutMilliseconds,
    maximumResponseBytes: options.maximumResponseBytes,
  });
  return (job: TaxSyncJob) => fetcher(job);
}

const configuredCredentialResolver = createConfiguredCredentialResolver({
  integrationKind: "tax",
  legacyEnvironmentName: "TAX_PROVIDER_CREDENTIALS",
  legacyLabel: "tributarias",
  environment: (name) => Deno.env.get(name),
});

export const fetchTaxDocuments = createTaxDocumentFetcher({
  resolveCredential: configuredCredentialResolver,
});
