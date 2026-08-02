import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActivationFunnel } from "../../domain/contracts/ActivationFunnelGateway";
import { throwIfSupabaseError } from "./publicSupabaseError";
import { mapActivationFunnel } from "./SupabaseActivationFunnelMapper";

export async function loadSupabaseActivationFunnel(
  client: SupabaseClient,
  days = 30,
): Promise<ActivationFunnel> {
  const boundedDays = Math.min(90, Math.max(1, Math.trunc(days)));
  const since = new Date(Date.now() - boundedDays * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const { data, error } = await client
    .from("activation_events_daily")
    .select("day, event_name, event_count")
    .gte("day", since)
    .order("day");
  throwIfSupabaseError(error, "No se pudo cargar la activación del piloto.");
  return mapActivationFunnel(data);
}
