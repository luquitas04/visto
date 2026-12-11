export type StripeSessionStatus = 'open' | 'complete' | 'expired';

export type StripePaymentStatus = 'paid' | 'unpaid' | 'no_payment_required';

export interface StripeSessionSnapshot {
  id: string;
  status: StripeSessionStatus | null;
  paymentStatus: StripePaymentStatus | null;
}

export interface StripeCreatedSession {
  id: string;
  url: string;
}

export interface StripeWebhookSession {
  id: string;
  paymentStatus: StripePaymentStatus | null;
  orderId: string | null;
}

export interface StripeWebhookEvent {
  id: string;
  type: string;
  session: StripeWebhookSession | null;
}
