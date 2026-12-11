import { api, bearer } from './support/api';
import { type Customer, loginAdmin, registerCustomer } from './support/auth';
import { findPurchasableVariant, type PurchasableVariant } from './support/catalog';

interface CartBody {
  items: { variantId: string; quantity: number }[];
  itemCount: number;
}

describe('cart and wishlist', () => {
  let customer: Customer;
  let target: PurchasableVariant;

  beforeAll(async () => {
    customer = await registerCustomer('cart');
    target = await findPurchasableVariant(await loginAdmin());
  });

  it('starts with an empty cart', async () => {
    const response = await api()
      .get('/cart')
      .set('authorization', bearer(customer.token))
      .expect(200);
    expect((response.body as CartBody).itemCount).toBe(0);
  });

  it('adds, updates and removes a cart item', async () => {
    const auth = bearer(customer.token);
    await api()
      .post('/cart/items')
      .set('authorization', auth)
      .send({ variantId: target.variantId, quantity: 1 })
      .expect(201);

    const updated = await api()
      .patch(`/cart/items/${target.variantId}`)
      .set('authorization', auth)
      .send({ quantity: 3 })
      .expect(200);
    expect((updated.body as CartBody).itemCount).toBe(3);

    const removed = await api()
      .delete(`/cart/items/${target.variantId}`)
      .set('authorization', auth)
      .expect(200);
    expect((removed.body as CartBody).items).toHaveLength(0);
  });

  it('rejects an invalid quantity with 400', async () => {
    await api()
      .post('/cart/items')
      .set('authorization', bearer(customer.token))
      .send({ variantId: target.variantId, quantity: 0 })
      .expect(400);
  });

  it('adds and removes a wishlist product', async () => {
    const auth = bearer(customer.token);
    await api()
      .post('/wishlist')
      .set('authorization', auth)
      .send({ productId: target.productId })
      .expect(201);

    const listed = await api().get('/wishlist').set('authorization', auth).expect(200);
    const items = (listed.body as { items: { product: { id: string } }[] }).items;
    expect(items.map((item) => item.product.id)).toContain(target.productId);

    await api().delete(`/wishlist/${target.productId}`).set('authorization', auth).expect(200);
    const after = await api().get('/wishlist').set('authorization', auth).expect(200);
    expect((after.body as { items: unknown[] }).items).toHaveLength(0);
  });
});
