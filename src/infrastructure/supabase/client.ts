import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { buildEnvironment } from "../../config/env";

let client: SupabaseClient | null = null;

export function getSupabaseClient() {
  const url = buildEnvironment.supabaseUrl;
  const publishableKey = buildEnvironment.supabasePublishableKey;
  if (!url || !publishableKey) return null;
  if (!client) {
    client = createClient(url, publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}
