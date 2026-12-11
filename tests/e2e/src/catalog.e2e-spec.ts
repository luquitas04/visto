import { api } from './support/api';
import { PRODUCT_SLUG } from './support/env';

interface ProductList {
  data: unknown[];
  meta: { page: number; pageSize: number; total: number };
}

describe('catalog', () => {
  it('lists products with the paginated shape', async () => {
    const response = await api().get('/products').expect(200);
    const body = response.body as ProductList;
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.meta).toEqual({
      page: expect.any(Number) as number,
      pageSize: expect.any(Number) as number,
      total: expect.any(Number) as number,
    });
  });

  it('returns a product by slug', async () => {
    const response = await api().get(`/products/${PRODUCT_SLUG}`).expect(200);
    expect((response.body as { slug: string }).slug).toBe(PRODUCT_SLUG);
  });

  it('returns 404 for an unknown slug', async () => {
    await api().get('/products/this-product-does-not-exist').expect(404);
  });
});
