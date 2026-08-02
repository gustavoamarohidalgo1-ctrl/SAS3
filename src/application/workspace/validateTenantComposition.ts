import type { OrganizationContext } from "../../domain/contracts/OrganizationGateway";
import type { CurrentSubscription } from "../../domain/contracts/SubscriptionGateway";

export function validateTenantComposition(
  organization: OrganizationContext,
  subscription: CurrentSubscription,
) {
  if (organization.region.currency !== subscription.currency) {
    throw new Error(
      "La suscripción no corresponde a la moneda de la organización.",
    );
  }
}
