import { describe, expect, it } from "vitest";
import type { OrganizationGateway } from "../../../domain/contracts/OrganizationGateway";
import { loadOrganizationContext } from "./loadOrganizationContext";

const identity = { id: "user-1", email: "owner@example.test" };
const context = {
  user: {
    id: identity.id,
    email: identity.email,
    name: "Dueña",
    role: "owner" as const,
    organizationName: "Empresa Uno",
  },
  region: {
    countryCode: "PE" as const,
    currency: "PEN" as const,
    timezone: "America/Lima",
    locale: "es-PE",
    taxIdLabel: "RUC",
    taxProvider: "tax-pe-v1",
    dataRegion: "south-america-west" as const,
    retentionDays: 2555,
  },
  memberCount: 3,
  teamMembers: [],
};

describe("loadOrganizationContext", () => {
  it("acepta un contexto que pertenece a la identidad", async () => {
    const gateway: OrganizationGateway = { current: async () => context };
    await expect(
      loadOrganizationContext(gateway, identity),
    ).resolves.toEqual(context);
  });

  it("rechaza contaminación de identidad entre contextos", async () => {
    const gateway: OrganizationGateway = {
      current: async () => ({
        ...context,
        user: { ...context.user, id: "another-user" },
      }),
    };
    await expect(loadOrganizationContext(gateway, identity)).rejects.toThrow(
      "no corresponde",
    );
  });
});
