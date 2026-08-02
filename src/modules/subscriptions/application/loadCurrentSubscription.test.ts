import { describe, expect, it } from "vitest";
import type { SubscriptionGateway } from "../../../domain/contracts/SubscriptionGateway";
import { loadCurrentSubscription } from "./loadCurrentSubscription";

const valid = {
  plan: "growth" as const,
  planName: "Crecimiento",
  status: "active" as const,
  currency: "PEN" as const,
  monthlyPriceMinor: 24900,
  currencyFractionDigits: 2,
  cancelAtPeriodEnd: false,
  entitlements: {
    invoicesPerMonth: 500,
    users: 5,
    apiAccess: true,
    automation: true,
  },
};

describe("loadCurrentSubscription", () => {
  it("devuelve el contrato comercial sin conocer al proveedor", async () => {
    const gateway: SubscriptionGateway = {
      current: async () => valid,
    };
    await expect(loadCurrentSubscription(gateway)).resolves.toEqual(valid);
  });

  it("rechaza capacidades inconsistentes en la frontera", async () => {
    const gateway: SubscriptionGateway = {
      current: async () => ({
        ...valid,
        entitlements: { ...valid.entitlements, users: 0 },
      }),
    };
    await expect(loadCurrentSubscription(gateway)).rejects.toThrow(
      "capacidades",
    );
  });

  it("rechaza proyecciones incompletas aunque provengan del adaptador", async () => {
    const gateway: SubscriptionGateway = {
      current: async () =>
        ({
          ...valid,
          entitlements: {
            users: 5,
            apiAccess: true,
            automation: true,
          },
        }) as never,
    };
    await expect(loadCurrentSubscription(gateway)).rejects.toThrow(
      "capacidades",
    );
  });
});
