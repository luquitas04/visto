import { OrderStatus } from '@visto/contracts';
import { api, bearer } from './support/api';
import { type Customer, loginAdmin, registerCustomer } from './support/auth';
import { findPurchasableVariant } from './support/catalog';
import { completeFakeSession } from './support/fake-stripe';
import { createOrder, type CreatedOrder, waitForOrder } from './support/orders';
import { buildEvent, sendSignedWebhook } from './support/webhook';

describe('admin orders', () => {
  let adminToken: string;
  let customer: Customer;
  let paidOrder: CreatedOrder;
  let cancelledOrder: CreatedOrder;

  beforeAll(async () => {
    adminToken = await loginAdmin();
    customer = await registerCustomer('admin-orders');
    const { variantId } = await findPurchasableVariant(adminToken);

    paidOrder = await createOrder(customer.token, variantId);
    await completeFakeSession(paidOrder.sessionId);
    await sendSignedWebhook(buildEvent('checkout.session.completed', paidOrder, 'paid')).expect(
      200,
    );
    await waitForOrder(
      customer.token,
      paidOrder.orderId,
      (order) => order.status === OrderStatus.PAID,
    );

    cancelledOrder = await createOrder(customer.token, variantId);
    await sendSignedWebhook(
      buildEvent('checkout.session.expired', cancelledOrder, 'unpaid'),
    ).expect(200);
    await waitForOrder(
      customer.token,
      cancelledOrder.orderId,
      (order) => order.status === OrderStatus.CANCELLED,
    );
  });

  it('moves a PAID order to SHIPPED', async () => {
    const response = await api()
      .patch(`/admin/orders/${paidOrder.orderId}`)
      .set('authorization', bearer(adminToken))
      .send({ status: OrderStatus.SHIPPED })
      .expect(200);
    expect((response.body as { status: string }).status).toBe(OrderStatus.SHIPPED);
  });

  it('rejects an invalid transition with 409', async () => {
    await api()
      .patch(`/admin/orders/${cancelledOrder.orderId}`)
      .set('authorization', bearer(adminToken))
      .send({ status: OrderStatus.SHIPPED })
      .expect(409);
  });

  it('forbids a customer from using admin endpoints', async () => {
    await api()
      .patch(`/admin/orders/${paidOrder.orderId}`)
      .set('authorization', bearer(customer.token))
      .send({ status: OrderStatus.SHIPPED })
      .expect(403);
  });
});
