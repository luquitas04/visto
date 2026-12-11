import { OrderCancelReason, OrderStatus } from '@visto/contracts';
import { api, bearer } from './support/api';
import { type Customer, loginAdmin, registerCustomer } from './support/auth';
import { findPurchasableVariant, readStock, type PurchasableVariant } from './support/catalog';
import { ORDER_QUANTITY } from './support/env';
import { completeFakeSession } from './support/fake-stripe';
import { createOrder, getOrder, type CreatedOrder, waitForOrder } from './support/orders';
import { sleep } from './support/poll';
import { buildEvent, sendSignedWebhook } from './support/webhook';

describe('purchase', () => {
  let adminToken: string;
  let customer: Customer;
  let target: PurchasableVariant;
  let initialStock: number;

  beforeAll(async () => {
    adminToken = await loginAdmin();
    customer = await registerCustomer('buyer');
    target = await findPurchasableVariant(adminToken);
    initialStock = await readStock(adminToken, target);
  });

  describe('paid order', () => {
    let order: CreatedOrder;
    let completedEvent: string;

    it('creates a pending order and reserves stock', async () => {
      order = await createOrder(customer.token, target.variantId);
      expect(order.checkoutUrl.length).toBeGreaterThan(0);
      expect(Number.isNaN(Date.parse(order.expiresAt))).toBe(false);

      const response = await getOrder(customer.token, order.orderId).expect(200);
      expect((response.body as { status: string }).status).toBe(OrderStatus.PENDING_PAYMENT);
      expect(await readStock(adminToken, target)).toBe(initialStock - ORDER_QUANTITY);
    });

    it('marks the order PAID on a signed completed webhook and empties the cart', async () => {
      expect(await completeFakeSession(order.sessionId)).toBe(200);
      completedEvent = buildEvent('checkout.session.completed', order, 'paid');
      await sendSignedWebhook(completedEvent).expect(200);

      const paid = await waitForOrder(
        customer.token,
        order.orderId,
        (value) => value.status === OrderStatus.PAID,
      );
      expect(paid.status).toBe(OrderStatus.PAID);

      const cart = await api()
        .get('/cart')
        .set('authorization', bearer(customer.token))
        .expect(200);
      expect((cart.body as { itemCount: number }).itemCount).toBe(0);
    });

    it('handles a replayed webhook idempotently and keeps stock consumed', async () => {
      await sendSignedWebhook(completedEvent).expect(200);
      await sleep(1500);

      const response = await getOrder(customer.token, order.orderId).expect(200);
      expect((response.body as { status: string }).status).toBe(OrderStatus.PAID);
      expect(await readStock(adminToken, target)).toBe(initialStock - ORDER_QUANTITY);
    });
  });

  describe('expired checkout session', () => {
    it('cancels with PAYMENT_FAILED and releases the stock', async () => {
      const before = await readStock(adminToken, target);
      const order = await createOrder(customer.token, target.variantId);
      expect(await readStock(adminToken, target)).toBe(before - ORDER_QUANTITY);

      await sendSignedWebhook(buildEvent('checkout.session.expired', order, 'unpaid')).expect(200);
      const cancelled = await waitForOrder(
        customer.token,
        order.orderId,
        (value) => value.status === OrderStatus.CANCELLED,
      );
      expect(cancelled.status).toBe(OrderStatus.CANCELLED);
      expect(cancelled.cancelReason).toBe(OrderCancelReason.PAYMENT_FAILED);
      expect(await readStock(adminToken, target)).toBe(before);
    });
  });

  describe('replaced pending order', () => {
    it('cancels the previous pending order with REPLACED', async () => {
      const first = await createOrder(customer.token, target.variantId);
      const second = await createOrder(customer.token, target.variantId);

      const replaced = await waitForOrder(
        customer.token,
        first.orderId,
        (value) => value.status === OrderStatus.CANCELLED,
      );
      expect(replaced.status).toBe(OrderStatus.CANCELLED);
      expect(replaced.cancelReason).toBe(OrderCancelReason.REPLACED);

      const current = await getOrder(customer.token, second.orderId).expect(200);
      expect((current.body as { status: string }).status).toBe(OrderStatus.PENDING_PAYMENT);
    });
  });
});
