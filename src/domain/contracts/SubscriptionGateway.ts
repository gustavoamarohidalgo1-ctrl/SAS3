import type { CurrencyCode } from "../models";

export type SubscriptionPlan = "trial" | "starter" | "growth" | "pro";
export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "cancelled";

export interface SubscriptionEntitlements {
  invoicesPerMonth: number;
  users: number;
  apiAccess: boolean;
  automation: boolean;
}

export interface CurrentSubscription {
  plan: SubscriptionPlan;
  planName: string;
  status: SubscriptionStatus;
  currency: CurrencyCode;
  monthlyPriceMinor: number;
  currencyFractionDigits: number;
  trialEndsAt?: string;
  currentPeriodEndsAt?: string;
  cancelAtPeriodEnd: boolean;
  entitlements: SubscriptionEntitlements;
}

export interface SubscriptionGateway {
  current(): Promise<CurrentSubscription>;
}
