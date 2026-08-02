import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SupabaseSubscriptionGateway } from "./SupabaseSubscriptionGateway";

describe("SupabaseSubscriptionGateway", () => {
  it("deriva la suscripción actual mediante un RPC sin selector de empresa", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        plan: "growth",
        planName: "Crecimiento",
        status: "active",
        currency: "PEN",
        currencyFractionDigits: 2,
        monthlyPriceMinor: 24900,
        cancelAtPeriodEnd: false,
        entitlements: {
          invoices_per_month: 500,
          users: 5,
          api_access: true,
          automation: true,
        },
      },
      error: null,
    });
    const gateway = new SupabaseSubscriptionGateway({
      rpc,
    } as unknown as SupabaseClient);
    await expect(gateway.current()).resolves.toMatchObject({
      plan: "growth",
      status: "active",
      entitlements: {
        invoicesPerMonth: 500,
        users: 5,
        apiAccess: true,
        automation: true,
      },
    });
    expect(rpc).toHaveBeenCalledWith("current_subscription");
  });
});
