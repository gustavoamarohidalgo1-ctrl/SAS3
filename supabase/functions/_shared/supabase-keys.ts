function configuredKey(
  collectionName: "SUPABASE_PUBLISHABLE_KEYS" | "SUPABASE_SECRET_KEYS",
  legacyName: "SUPABASE_ANON_KEY" | "SUPABASE_SERVICE_ROLE_KEY",
) {
  const collection = Deno.env.get(collectionName);
  if (collection) {
    try {
      const keys = JSON.parse(collection) as Record<string, unknown>;
      const selected = keys.default;
      if (typeof selected === "string" && selected.length > 20) return selected;
    } catch {
      throw new Error(`${collectionName} debe ser un objeto JSON válido.`);
    }
  }
  const legacy = Deno.env.get(legacyName);
  if (legacy) return legacy;
  throw new Error(`${collectionName} no está configurada.`);
}

export function supabasePublishableKey() {
  return configuredKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
}

export function supabaseSecretKey() {
  return configuredKey("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
}
