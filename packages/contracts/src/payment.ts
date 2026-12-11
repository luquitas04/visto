export const PAYMENT_CURRENCY = 'ars';

export const STRIPE_MINOR_UNITS_PER_PESO = 100;

export enum PaymentStatus {
  PENDING = 'PENDING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
  EXPIRED = 'EXPIRED',
}

export enum PaymentFailureReason {
  EXPIRED = 'EXPIRED',
  FAILED = 'FAILED',
}

export interface CheckoutLineItem {
  name: string;
  unitPrice: number;
  quantity: number;
  imageUrl: string | null;
}

export interface CreateCheckoutSessionPayload {
  orderId: string;
  items: CheckoutLineItem[];
  total: number;
  expiresAt: string;
}

export interface CheckoutSessionResult {
  paymentId: string;
  sessionId: string;
  checkoutUrl: string;
  expiresAt: string;
}

export interface ExpireCheckoutSessionPayload {
  orderId: string;
}

export enum ExpireCheckoutSessionOutcome {
  EXPIRED = 'EXPIRED',
  ALREADY_PAID = 'ALREADY_PAID',
  NOT_FOUND = 'NOT_FOUND',
}

export interface ExpireCheckoutSessionResult {
  orderId: string;
  outcome: ExpireCheckoutSessionOutcome;
}

export interface HandleWebhookPayload {
  rawBodyBase64: string;
  signature: string;
}

export interface HandleWebhookResult {
  received: true;
  isDuplicate: boolean;
}

export interface PaymentSucceededData {
  orderId: string;
  paymentId: string;
  amount: number;
}

export interface PaymentFailedData {
  orderId: string;
  paymentId: string;
  reason: PaymentFailureReason;
}
