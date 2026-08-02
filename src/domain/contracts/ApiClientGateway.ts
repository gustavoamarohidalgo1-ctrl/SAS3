export const apiClientScopes = [
  "portfolio:read",
  "client-risks:read",
  "invoices:read",
  "clients:read",
] as const;

export type ApiClientScope = (typeof apiClientScopes)[number];

export interface ApiClient {
  id: string;
  name: string;
  environment: "sandbox" | "production";
  contactName: string;
  contactEmail: string;
  keyPrefix: string;
  scopes: ApiClientScope[];
  requestsPerMinute: number;
  expiresAt: string;
  revokedAt?: string;
  lastUsedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApiClientSecret {
  id: string;
  keyPrefix: string;
  apiKey: string;
  revealedAt: string;
}

export interface CreateApiClientGatewayInput {
  name: string;
  environment: "sandbox" | "production";
  contactName: string;
  contactEmail: string;
  scopes: ApiClientScope[];
  requestsPerMinute: number;
  expiresAt: string;
}

export interface ApiClientGateway {
  list(): Promise<ApiClient[]>;
  create(input: CreateApiClientGatewayInput): Promise<ApiClientSecret>;
  rotate(apiClientId: string): Promise<ApiClientSecret>;
  revoke(apiClientId: string): Promise<void>;
}
