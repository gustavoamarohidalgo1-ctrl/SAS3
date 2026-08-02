import { describe, expect, it } from "vitest";
import type { OrganizationContext } from "../../domain/contracts/OrganizationGateway";
import type { CurrentSubscription } from "../../domain/contracts/SubscriptionGateway";
import { validateTenantComposition } from "./validateTenantComposition";

const organization = {
  user: {
    id: "owner-1",
    name: "Owner",
    email: "owner@example.test",
    role: "owner",
    organizationName: "Demo",
  },
  region: { currency: "PEN" },
  memberCount: 1,
  teamMembers: [],
} as unknown as OrganizationContext;
const subscription = { currency: "PEN" } as CurrentSubscription;

describe("validateTenantComposition", () => {
  it("acepta contratos de la misma región monetaria", () => {
    expect(() =>
      validateTenantComposition(organization, subscription),
    ).not.toThrow();
  });

  it("rechaza composición de contextos incompatibles", () => {
    expect(() =>
      validateTenantComposition(organization, {
        ...subscription,
        currency: "COP",
      }),
    ).toThrow("no corresponde");
  });
});
