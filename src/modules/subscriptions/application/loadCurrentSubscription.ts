import type {
  CurrentSubscription,
  SubscriptionGateway,
} from "../../../domain/contracts/SubscriptionGateway";
import type { CurrencyCode } from "../../../domain/models";

export function trialSubscription(
  currency: CurrencyCode,
): CurrentSubscription {
  return {
    plan: "trial",
    planName: "Prueba",
    status: "trialing",
    currency,
    monthlyPriceMinor: 0,
    currencyFractionDigits: currency === "CLP" ? 0 : 2,
    cancelAtPeriodEnd: false,
    entitlements: {
      invoicesPerMonth: 500,
      users: 5,
      apiAccess: true,
      automation: true,
    },
  };
}

export async function loadCurrentSubscription(
  gateway: SubscriptionGateway,
): Promise<CurrentSubscription> {
  const subscription = await gateway.current();
  if (
    !Number.isSafeInteger(subscription.monthlyPriceMinor) ||
    subscription.monthlyPriceMinor < 0 ||
    !Number.isInteger(subscription.currencyFractionDigits) ||
    subscription.currencyFractionDigits < 0 ||
    subscription.currencyFractionDigits > 4
  ) {
    throw new Error("El precio del plan no puede ser negativo.");
  }
  if (
    !Number.isSafeInteger(subscription.entitlements.invoicesPerMonth) ||
    subscription.entitlements.invoicesPerMonth < 0 ||
    !Number.isSafeInteger(subscription.entitlements.users) ||
    subscription.entitlements.users < 1 ||
    typeof subscription.entitlements.apiAccess !== "boolean" ||
    typeof subscription.entitlements.automation !== "boolean"
  ) {
    throw new Error("Las capacidades del plan son inválidas.");
  }
  return subscription;
}
