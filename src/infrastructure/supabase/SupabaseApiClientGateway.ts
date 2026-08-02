import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ApiClient,
  ApiClientGateway,
  ApiClientScope,
  ApiClientSecret,
  CreateApiClientGatewayInput,
} from "../../domain/contracts/ApiClientGateway";

interface ApiClientRow {
  id: string;
  name: string;
  environment: "sandbox" | "production";
  contact_name: string;
  contact_email: string;
  key_prefix: string;
  scopes: ApiClientScope[];
  requests_per_minute: number;
  expires_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapClient(row: ApiClientRow): ApiClient {
  return {
    id: row.id,
    name: row.name,
    environment: row.environment,
    contactName: row.contact_name,
    contactEmail: row.contact_email,
    keyPrefix: row.key_prefix,
    scopes: row.scopes,
    requestsPerMinute: row.requests_per_minute,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at ?? undefined,
    lastUsedAt: row.last_used_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSecret(value: Record<string, unknown>): ApiClientSecret {
  return {
    id: String(value.id),
    keyPrefix: String(value.keyPrefix),
    apiKey: String(value.apiKey),
    revealedAt: String(value.createdAt ?? value.rotatedAt),
  };
}

export class SupabaseApiClientGateway implements ApiClientGateway {
  constructor(private readonly client: SupabaseClient) {}

  async list() {
    const { data, error } = await this.client
      .from("api_clients")
      .select(
        "id, name, environment, contact_name, contact_email, key_prefix, scopes, requests_per_minute, expires_at, revoked_at, last_used_at, created_at, updated_at",
      )
      .order("created_at", { ascending: false });
    if (error) throw error;
    return ((data ?? []) as ApiClientRow[]).map(mapClient);
  }

  async create(input: CreateApiClientGatewayInput) {
    const { data, error } = await this.client.rpc("create_api_client", {
      client_name: input.name,
      requested_environment: input.environment,
      requested_contact_name: input.contactName,
      requested_contact_email: input.contactEmail,
      requested_scopes: input.scopes,
      requested_requests_per_minute: input.requestsPerMinute,
      requested_expires_at: input.expiresAt,
    });
    if (error) throw error;
    return mapSecret(data as Record<string, unknown>);
  }

  async rotate(apiClientId: string) {
    const { data, error } = await this.client.rpc("rotate_api_client", {
      requested_api_client_id: apiClientId,
    });
    if (error) throw error;
    return mapSecret(data as Record<string, unknown>);
  }

  async revoke(apiClientId: string) {
    const { error } = await this.client.rpc("revoke_api_client", {
      requested_api_client_id: apiClientId,
    });
    if (error) throw error;
  }
}
