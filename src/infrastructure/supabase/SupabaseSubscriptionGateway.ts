import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CurrentSubscription,
  SubscriptionGateway,
} from "../../domain/contracts/SubscriptionGateway";

type SubscriptionProjection = Omit<CurrentSubscription, "entitlements"> & {
  entitlements: {
    invoices_per_month: number;
    users: number;
    api_access: boolean;
    automation: boolean;
  };
};

export class SupabaseSubscriptionGateway implements SubscriptionGateway {
  constructor(private readonly client: SupabaseClient) {}

  async current(): Promise<CurrentSubscription> {
    const { data, error } = await this.client.rpc("current_subscription");
    if (error) throw error;
    const projection = data as SubscriptionProjection;
    return {
      ...projection,
      entitlements: {
        invoicesPerMonth: projection.entitlements.invoices_per_month,
        users: projection.entitlements.users,
        apiAccess: projection.entitlements.api_access,
        automation: projection.entitlements.automation,
      },
    };
  }
}
