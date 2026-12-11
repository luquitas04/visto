import { OrderStatus } from '@visto/contracts';
import { api } from './support/api';
import { type Customer, loginAdmin, registerCustomer } from './support/auth';
import { findPurchasableVariant } from './support/catalog';
import { createOrder, type CreatedOrder, getOrder } from './support/orders';
import { buildEvent, sendWebhook, signPayload } from './support/webhook';

describe('access control', () => {
  let owner: Customer;
  let stranger: Customer;
  let order: CreatedOrder;

  beforeAll(async () => {
    const adminToken = await loginAdmin();
    const { variantId } = await findPurchasableVariant(adminToken);
    owner = await registerCustomer('owner');
    stranger = await registerCustomer('stranger');
    order = await createOrder(owner.token, variantId);
  });

  it('returns 404 when another customer reads the order', async () => {
    await getOrder(stranger.token, order.orderId).expect(404);
  });

  it('returns 401 for unauthenticated order requests', async () => {
    await api().get(`/orders/${order.orderId}`).expect(401);
    await api().post('/orders').expect(401);
  });

  it('rejects a webhook without signature with 400', async () => {
    await sendWebhook(buildEvent('checkout.session.completed', order, 'paid')).expect(400);
  });

  it('rejects a webhook with a bad signature with 400 and leaves the order untouched', async () => {
    const payload = buildEvent('checkout.session.completed', order, 'paid');
    await sendWebhook(payload, signPayload(payload, 'whsec_wrong_secret')).expect(400);

    const response = await getOrder(owner.token, order.orderId).expect(200);
    expect((response.body as { status: string }).status).toBe(OrderStatus.PENDING_PAYMENT);
  });
});
