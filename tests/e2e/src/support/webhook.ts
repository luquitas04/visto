import { randomUUID } from 'node:crypto';
import Stripe from 'stripe';
import { api } from './api';
import { STRIPE_WEBHOOK_SECRET } from './env';
import type { CreatedOrder } from './orders';

const stripe = new Stripe('sk_test_e2e_signing');

export const WEBHOOK_PATH = '/payments/webhook';

export function buildEvent(
  type: 'checkout.session.completed' | 'checkout.session.expired',
  order: CreatedOrder,
  paymentStatus: 'paid' | 'unpaid',
): string {
  return JSON.stringify({
    id: `evt_e2e_${randomUUID().replaceAll('-', '')}`,
    object: 'event',
    type,
    data: {
      object: {
        id: order.sessionId,
        object: 'checkout.session',
        payment_status: paymentStatus,
        client_reference_id: order.orderId,
        metadata: { orderId: order.orderId },
      },
    },
  });
}

export function signPayload(payload: string, secret: string = STRIPE_WEBHOOK_SECRET): string {
  return stripe.webhooks.generateTestHeaderString({ payload, secret });
}

export function sendWebhook(
  payload: string,
  signature?: string,
): ReturnType<ReturnType<typeof api>['post']> {
  const call = api().post(WEBHOOK_PATH).set('content-type', 'application/json');
  if (signature) {
    call.set('stripe-signature', signature);
  }
  return call.send(payload);
}

export function sendSignedWebhook(payload: string): ReturnType<ReturnType<typeof api>['post']> {
  return sendWebhook(payload, signPayload(payload));
}
