import { OrderCancelReason, OrderStatus } from '@visto/contracts';
import { loginAdmin, registerCustomer } from './support/auth';
import { findPurchasableVariant, readStock } from './support/catalog';
import { EXPIRATION_TIMEOUT_MS, ORDER_QUANTITY } from './support/env';
import { expireOrderInDatabase } from './support/database';
import { readFakeSession } from './support/fake-stripe';
import { createOrder, waitForExpiration } from './support/orders';

describe('order expiration', () => {
  it(
    'cancels a stale order with EXPIRED, expires the session and releases the stock',
    async () => {
      const adminToken = await loginAdmin();
      const customer = await registerCustomer('expiring');
      const target = await findPurchasableVariant(adminToken);
      const initialStock = await readStock(adminToken, target);

      const order = await createOrder(customer.token, target.variantId);
      expect(await readStock(adminToken, target)).toBe(initialStock - ORDER_QUANTITY);

      expireOrderInDatabase(order.orderId);
      const expired = await waitForExpiration(customer.token, order.orderId);

      expect(expired.status).toBe(OrderStatus.CANCELLED);
      expect(expired.cancelReason).toBe(OrderCancelReason.EXPIRED);
      expect((await readFakeSession(order.sessionId)).status).toBe('expired');
      expect(await readStock(adminToken, target)).toBe(initialStock);
    },
    EXPIRATION_TIMEOUT_MS + 20_000,
  );
});
