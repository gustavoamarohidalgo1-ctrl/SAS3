import type { PaymentMethod } from "../models";

export interface RegisterPaymentInput {
  invoiceId: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  reference?: string;
  idempotencyKey: string;
}

export interface RegisterPaymentResult {
  paymentId: string;
  invoiceId: string;
  remainingBalance: number;
  eventId: string;
}

export interface PaymentCommandGateway {
  registerPayment(
    input: RegisterPaymentInput,
  ): Promise<RegisterPaymentResult>;
}
